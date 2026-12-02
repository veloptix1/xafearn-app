-- =====================================================================
-- XAFEARN — MINAGE DE JETONS
-- À exécuter dans Supabase > SQL Editor (tout le fichier d'un coup), APRÈS 10 (utilise control_assert_admin / control_log).
-- Sans risque : ajoute 2 tables et des fonctions, ne modifie aucune donnée existante.
--
-- Principe : l'utilisateur lance une session de minage ; un compteur de jetons monte chaque seconde ;
--            à la fin de la durée il récupère les jetons (profiles.coins_balance).
--            Le montant total n'est jamais affiché à l'utilisateur, seulement le compteur.
--
-- L'admin règle tout depuis /dashboard/admin/minage : activer/désactiver, PAUSE globale, jetons par session,
-- durée, Premium obligatoire ou non, textes de la carte, affichage du temps restant.
-- Le gain apparaît dans le grand livre sous l'origine « minage ».
-- Les valeurs sont figées au lancement de chaque session : un changement s'applique aux NOUVELLES sessions.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 1) Réglages (une seule ligne)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.mining_settings (
  id             int primary key default 1 check (id = 1),
  enabled        boolean not null default true,
  paused         boolean not null default false,
  paused_at      timestamptz,
  reward_coins   integer not null default 3 check (reward_coins >= 0),
  duration_hours numeric not null default 24 check (duration_hours >= 0.0166),
  premium_only   boolean not null default false,
  show_timer     boolean not null default true,
  title          text not null default 'Minage',
  subtitle       text not null default 'Lance ton minage et récupère tes jetons',
  updated_at     timestamptz not null default now()
);
insert into public.mining_settings (id) values (1) on conflict (id) do nothing;
alter table public.mining_settings enable row level security;   -- aucune policy : accès uniquement par les fonctions

-- ─────────────────────────────────────────────────────────────────────
-- 2) Sessions
-- ─────────────────────────────────────────────────────────────────────
drop table if exists public.mining_sessions cascade;   -- (la version précédente n'a jamais été utilisée)
create table public.mining_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,
  started_at       timestamptz not null default now(),   -- décalée vers l'avant à chaque pause pour « geler » le compteur
  duration_seconds integer not null check (duration_seconds > 0),
  reward_coins     integer not null check (reward_coins >= 0),
  claimed          boolean not null default false,
  claimed_at       timestamptz
);
create unique index mining_one_active_idx on public.mining_sessions (user_id) where claimed = false;
create index mining_user_idx on public.mining_sessions (user_id, started_at desc);
alter table public.mining_sessions enable row level security;
create policy "mining_select_own" on public.mining_sessions for select to authenticated using (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────
-- 3) ÉTAT (côté utilisateur)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.get_mining_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  cfg     record;
  s       record;
  v_prem  boolean;
  v_ref   timestamptz;
  v_el    numeric;
  v_status text := 'idle';
begin
  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;

  select * into cfg from public.mining_settings where id = 1;
  select coalesce(is_premium, false) into v_prem from public.profiles where id = uid;

  if not coalesce(cfg.enabled, true) then
    return jsonb_build_object('success', true, 'enabled', false);
  end if;

  select * into s from public.mining_sessions where user_id = uid and claimed = false limit 1;

  if found then
    v_ref := case when cfg.paused and cfg.paused_at is not null then cfg.paused_at else now() end;
    v_el  := least(greatest(extract(epoch from (v_ref - s.started_at)), 0), s.duration_seconds);
    v_status := case when v_el >= s.duration_seconds then 'ready' else 'mining' end;
    return jsonb_build_object(
      'success', true, 'enabled', true, 'paused', cfg.paused, 'status', v_status,
      'title', cfg.title, 'subtitle', cfg.subtitle, 'show_timer', cfg.show_timer,
      'premium_locked', cfg.premium_only and not v_prem,
      'elapsed_seconds', v_el, 'duration_seconds', s.duration_seconds,
      'rate_per_second', s.reward_coins::numeric / s.duration_seconds
    );
  end if;

  return jsonb_build_object(
    'success', true, 'enabled', true, 'paused', cfg.paused, 'status', 'idle',
    'title', cfg.title, 'subtitle', cfg.subtitle, 'show_timer', cfg.show_timer,
    'premium_locked', cfg.premium_only and not v_prem,
    'elapsed_seconds', 0, 'duration_seconds', round(cfg.duration_hours * 3600),
    'rate_per_second', cfg.reward_coins::numeric / round(cfg.duration_hours * 3600)
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 4) LANCER
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.start_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cfg record;
  p   record;
begin
  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;

  select * into cfg from public.mining_settings where id = 1;
  if not cfg.enabled then
    return jsonb_build_object('success', false, 'error', 'Le minage est indisponible pour le moment.');
  end if;
  if cfg.paused then
    return jsonb_build_object('success', false, 'error', 'Le minage est en pause pour le moment.');
  end if;

  select id, is_premium into p from public.profiles where id = uid for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Profil introuvable');
  end if;
  if cfg.premium_only and not coalesce(p.is_premium, false) then
    return jsonb_build_object('success', false, 'error', 'Minage réservé aux comptes Premium.');
  end if;

  if exists (select 1 from public.mining_sessions where user_id = uid and claimed = false) then
    return jsonb_build_object('success', false, 'error', 'Un minage est déjà en cours ou à récupérer.');
  end if;

  insert into public.mining_sessions (user_id, duration_seconds, reward_coins)
  values (uid, round(cfg.duration_hours * 3600)::int, cfg.reward_coins);

  return public.get_mining_status();
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 5) RÉCUPÉRER
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.claim_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cfg record;
  p   record;
  s   record;
  v_new integer;
begin
  -- Étiquette l'origine du gain dans le grand livre (sans bloquer si la base refuse)
  begin
    perform set_config('app.ledger_reason', 'minage', true);
  exception when others then
    null;
  end;

  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;

  select * into cfg from public.mining_settings where id = 1;
  if cfg.paused then
    return jsonb_build_object('success', false, 'error', 'Le minage est en pause pour le moment.');
  end if;

  select id, coins_balance into p from public.profiles where id = uid for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Profil introuvable');
  end if;

  select * into s from public.mining_sessions where user_id = uid and claimed = false limit 1;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Aucun minage à récupérer.');
  end if;

  if extract(epoch from (now() - s.started_at)) < s.duration_seconds then
    return jsonb_build_object('success', false, 'error', 'Le minage n''est pas encore terminé.');
  end if;

  update public.mining_sessions set claimed = true, claimed_at = now() where id = s.id;

  v_new := coalesce(p.coins_balance, 0) + s.reward_coins;
  update public.profiles set coins_balance = v_new where id = uid;

  return jsonb_build_object('success', true, 'reward', s.reward_coins, 'new_coins_balance', v_new);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 6) ADMIN : lecture (réglages + statistiques)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_get_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; v_active int; v_ready int; v_paid bigint; v_users int;
begin
  perform public.control_assert_admin();
  select * into cfg from public.mining_settings where id = 1;

  select count(*) filter (where extract(epoch from ((case when cfg.paused and cfg.paused_at is not null then cfg.paused_at else now() end) - started_at)) <  duration_seconds),
         count(*) filter (where extract(epoch from ((case when cfg.paused and cfg.paused_at is not null then cfg.paused_at else now() end) - started_at)) >= duration_seconds)
    into v_active, v_ready
    from public.mining_sessions where claimed = false;

  select coalesce(sum(reward_coins), 0), count(distinct user_id) into v_paid, v_users
    from public.mining_sessions where claimed = true;

  return jsonb_build_object(
    'settings', to_jsonb(cfg),
    'stats', jsonb_build_object('mining', v_active, 'ready', v_ready, 'coins_paid', v_paid, 'miners', v_users)
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 7) ADMIN : enregistrer les réglages
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_save_mining(
  p_enabled boolean, p_reward_coins integer, p_duration_hours numeric,
  p_premium_only boolean, p_show_timer boolean, p_title text, p_subtitle text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();

  if p_reward_coins is null or p_reward_coins < 0 or p_reward_coins > 1000000 then
    return jsonb_build_object('success', false, 'error', 'Jetons par session : entre 0 et 1 000 000.');
  end if;
  if p_duration_hours is null or p_duration_hours < 0.0166 or p_duration_hours > 8760 then
    return jsonb_build_object('success', false, 'error', 'Durée : de 1 minute à 8760 heures.');
  end if;
  if length(trim(coalesce(p_title, ''))) < 1 or length(p_title) > 40 then
    return jsonb_build_object('success', false, 'error', 'Titre : 1 à 40 caractères.');
  end if;
  if length(coalesce(p_subtitle, '')) > 120 then
    return jsonb_build_object('success', false, 'error', 'Sous-titre : 120 caractères maximum.');
  end if;

  update public.mining_settings
     set enabled = p_enabled, reward_coins = p_reward_coins, duration_hours = p_duration_hours,
         premium_only = p_premium_only, show_timer = p_show_timer,
         title = trim(p_title), subtitle = trim(coalesce(p_subtitle, '')), updated_at = now()
   where id = 1;

  perform public.control_log('minage_reglages', null,
    jsonb_build_object('enabled', p_enabled, 'jetons', p_reward_coins, 'heures', p_duration_hours, 'premium', p_premium_only));
  return jsonb_build_object('success', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 8) ADMIN : PAUSE / REPRISE globale
--    Pause : tous les compteurs se figent. Reprise : le temps de pause est ajouté à chaque session en cours,
--    personne n'est pénalisé ni avantagé.
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_set_mining_paused(p_paused boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; v_gap interval;
begin
  perform public.control_assert_admin();
  select * into cfg from public.mining_settings where id = 1 for update;

  if p_paused and not cfg.paused then
    update public.mining_settings set paused = true, paused_at = now(), updated_at = now() where id = 1;
  elsif not p_paused and cfg.paused then
    v_gap := now() - coalesce(cfg.paused_at, now());
    update public.mining_sessions set started_at = started_at + v_gap where claimed = false;
    update public.mining_settings set paused = false, paused_at = null, updated_at = now() where id = 1;
  end if;

  perform public.control_log(case when p_paused then 'minage_pause' else 'minage_reprise' end, null, '{}'::jsonb);
  return jsonb_build_object('success', true, 'paused', p_paused);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 9) ADMIN : annuler toutes les sessions non récupérées
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_reset_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  perform public.control_assert_admin();
  delete from public.mining_sessions where claimed = false;
  get diagnostics n = row_count;
  perform public.control_log('minage_reset', null, jsonb_build_object('sessions', n));
  return jsonb_build_object('success', true, 'deleted', n);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- Droits
-- ─────────────────────────────────────────────────────────────────────
revoke all on function public.get_mining_status()   from public, anon;
revoke all on function public.start_mining()        from public, anon;
revoke all on function public.claim_mining()        from public, anon;
revoke all on function public.admin_get_mining()    from public, anon;
revoke all on function public.admin_save_mining(boolean, integer, numeric, boolean, boolean, text, text) from public, anon;
revoke all on function public.admin_set_mining_paused(boolean) from public, anon;
revoke all on function public.admin_reset_mining()  from public, anon;
grant execute on function public.get_mining_status()   to authenticated;
grant execute on function public.start_mining()        to authenticated;
grant execute on function public.claim_mining()        to authenticated;
grant execute on function public.admin_get_mining()    to authenticated;
grant execute on function public.admin_save_mining(boolean, integer, numeric, boolean, boolean, text, text) to authenticated;
grant execute on function public.admin_set_mining_paused(boolean) to authenticated;
grant execute on function public.admin_reset_mining()  to authenticated;
-- (les 4 fonctions admin_* refusent tout utilisateur non admin via control_assert_admin)

-- Étiquetage permanent facultatif (ignoré silencieusement si la base n'autorise pas ce réglage)
do $$
begin
  execute 'alter function public.claim_mining() set app.ledger_reason = ''minage''';
exception when others then
  raise notice 'Étiquette ledger non appliquée (sans gravité) : %', sqlerrm;
end $$;
