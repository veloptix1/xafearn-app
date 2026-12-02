-- =====================================================================
-- XAFEARN — MACHINES DE MINAGE (location contre des jetons)
-- À exécuter dans Supabase > SQL Editor (tout le fichier d'un coup), APRÈS 14_minage.sql.
-- Sans risque : ajoute 2 tables, remplace les fonctions du minage (même noms) et ajoute des notifications.
--
-- Principe : l'utilisateur loue une machine (jetons débités). Pendant la location, et seulement pendant qu'un
--            minage tourne, son compteur monte plus vite : gain × multiplicateur. Une machine peut aussi donner
--            un bonus de jetons par session et une récolte automatique.
-- L'admin modifie tout (prix, durée, multiplicateur, bonus…) depuis /dashboard/admin/minage.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 1) Catalogue des machines (modifiable par l'admin)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.mining_machines (
  id             uuid primary key default gen_random_uuid(),
  art            text not null default 'rig',           -- dessin : rig, asic, rack, container, solar, cluster, titan
  name           text not null,
  description    text not null default '',
  price_coins    integer not null check (price_coins >= 0),
  duration_hours numeric not null check (duration_hours >= 0.0166),
  multiplier     numeric not null default 2 check (multiplier >= 1 and multiplier <= 100),
  bonus_coins    integer not null default 0 check (bonus_coins >= 0),   -- jetons offerts à chaque session récoltée
  auto_claim     boolean not null default false,                         -- récolte automatique à la fin du minage
  enabled        boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now()
);
alter table public.mining_machines enable row level security;
drop policy if exists "machines_select_enabled" on public.mining_machines;
create policy "machines_select_enabled" on public.mining_machines
  for select to authenticated using (enabled);

-- ─────────────────────────────────────────────────────────────────────
-- 2) Locations
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.machine_rentals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  machine_id   uuid references public.mining_machines(id) on delete set null,
  machine_name text not null,
  art          text not null default 'rig',
  multiplier   numeric not null,
  bonus_coins  integer not null default 0,
  auto_claim   boolean not null default false,
  price_paid   integer not null,
  started_at   timestamptz not null default now(),   -- décalée avec les sessions lors d'une pause globale
  ends_at      timestamptz not null,
  expiry_notified boolean not null default false
);
create index if not exists rentals_user_idx on public.machine_rentals (user_id, ends_at desc);
alter table public.machine_rentals enable row level security;
drop policy if exists "rentals_select_own" on public.machine_rentals;
create policy "rentals_select_own" on public.machine_rentals
  for select to authenticated using (user_id = auth.uid());

-- Colonne de suivi des notifications « minage terminé »
alter table public.mining_sessions add column if not exists done_notified boolean not null default false;

-- ─────────────────────────────────────────────────────────────────────
-- 3) Les 7 machines de départ (une seule fois, si le catalogue est vide)
-- ─────────────────────────────────────────────────────────────────────
insert into public.mining_machines (art, name, description, price_coins, duration_hours, multiplier, bonus_coins, auto_claim, sort_order)
select * from (values
  ('rig',       'Mini Rig',          'Le petit rig de démarrage : double ton gain pendant 2 heures.',                    30,    2,   2,    0, false, 1),
  ('asic',      'Turbo ASIC',        'Boîtier ASIC à double ventilateur : gain ×3 pendant 24 heures, récolte automatique.', 150,  24,  3,    0, true,  2),
  ('rack',      'Rack Pro',          'Serveur en rack, 6 heures de puissance pour une session bien remplie.',            80,    6,   2.5,  0, false, 3),
  ('container', 'Container Farm',    'Ferme en conteneur : gain ×3 pendant 48 heures et un petit bonus à chaque session.', 300, 48,  3,    2, false, 4),
  ('solar',     'Solar Farm',        'Ferme solaire : gain ×3,5 pendant 72 heures, récolte automatique.',                500,   72,  3.5,  0, true,  5),
  ('cluster',   'Cyber Cluster',     'Grappe refroidie par liquide : gain ×4 pendant 7 jours et un bonus par session.',  900,   168, 4,    5, false, 6),
  ('titan',     'XAFEARN Titan',     'La machine ultime : gain ×5 pendant 30 jours, gros bonus par session, récolte automatique.', 2000, 720, 5, 20, true, 7)
) as v(art, name, description, price_coins, duration_hours, multiplier, bonus_coins, auto_claim, sort_order)
where not exists (select 1 from public.mining_machines);

-- ─────────────────────────────────────────────────────────────────────
-- 4) Calcul du gain (jetons minés) d'une session à un instant donné — base + boost des machines
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.mining_earned(p_session_id uuid, p_ref timestamptz)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s record; v_rate numeric; v_el numeric; v_end timestamptz; v_boost numeric;
begin
  select * into s from public.mining_sessions where id = p_session_id;
  if not found then return 0; end if;
  v_rate := s.reward_coins::numeric / s.duration_seconds;
  v_el   := least(greatest(extract(epoch from (p_ref - s.started_at)), 0), s.duration_seconds);
  v_end  := s.started_at + (s.duration_seconds * interval '1 second');

  select coalesce(sum(v_rate * (r.multiplier - 1) *
           greatest(0, extract(epoch from (least(r.ends_at, v_end, p_ref) - greatest(r.started_at, s.started_at))))), 0)
    into v_boost
    from public.machine_rentals r where r.user_id = s.user_id;

  return v_rate * v_el + v_boost;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 5) État du minage (remplace la version précédente)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.get_mining_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cfg record; s record; v_prem boolean; v_ref timestamptz; v_el numeric;
  v_status text := 'idle'; v_rate numeric; v_mult numeric := 1; v_next numeric; v_active jsonb;
begin
  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;

  select * into cfg from public.mining_settings where id = 1;
  select coalesce(is_premium, false) into v_prem from public.profiles where id = uid;

  if not coalesce(cfg.enabled, true) then
    return jsonb_build_object('success', true, 'enabled', false);
  end if;

  v_ref := case when cfg.paused and cfg.paused_at is not null then cfg.paused_at else now() end;

  -- machines en cours de location
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'name', r.machine_name, 'art', r.art, 'multiplier', r.multiplier,
           'ends_in_seconds', greatest(extract(epoch from (r.ends_at - v_ref)), 0)) order by r.ends_at), '[]'::jsonb),
         coalesce(1 + sum(r.multiplier - 1), 1),
         min(extract(epoch from (r.ends_at - v_ref)))
    into v_active, v_mult, v_next
    from public.machine_rentals r where r.user_id = uid and r.ends_at > v_ref;

  select * into s from public.mining_sessions where user_id = uid and claimed = false limit 1;

  if found then
    v_el := least(greatest(extract(epoch from (v_ref - s.started_at)), 0), s.duration_seconds);
    v_status := case when v_el >= s.duration_seconds then 'ready' else 'mining' end;
    v_rate := case when v_status = 'mining' and not cfg.paused
                   then (s.reward_coins::numeric / s.duration_seconds) * v_mult else 0 end;
    return jsonb_build_object(
      'success', true, 'enabled', true, 'paused', cfg.paused, 'status', v_status,
      'title', cfg.title, 'subtitle', cfg.subtitle, 'show_timer', cfg.show_timer,
      'premium_locked', cfg.premium_only and not v_prem,
      'elapsed_seconds', v_el, 'duration_seconds', s.duration_seconds,
      'mined', public.mining_earned(s.id, v_ref),
      'rate_per_second', v_rate, 'boost', v_mult,
      'next_change_seconds', least(coalesce(v_next, 1e9), s.duration_seconds - v_el),
      'machines', v_active
    );
  end if;

  return jsonb_build_object(
    'success', true, 'enabled', true, 'paused', cfg.paused, 'status', 'idle',
    'title', cfg.title, 'subtitle', cfg.subtitle, 'show_timer', cfg.show_timer,
    'premium_locked', cfg.premium_only and not v_prem,
    'elapsed_seconds', 0, 'duration_seconds', round(cfg.duration_hours * 3600),
    'mined', 0, 'rate_per_second', 0, 'boost', v_mult, 'next_change_seconds', 1e9, 'machines', v_active
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 6) Récupération (fonction interne + version utilisateur) — base + boost + bonus des machines
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.mining_claim_internal(p_uid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p record; s record; v_end timestamptz; v_total numeric; v_bonus integer; v_gain integer; v_new integer;
begin
  begin perform set_config('app.ledger_reason', 'minage', true); exception when others then null; end;

  select id, coins_balance into p from public.profiles where id = p_uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;

  select * into s from public.mining_sessions where user_id = p_uid and claimed = false limit 1;
  if not found then return jsonb_build_object('success', false, 'error', 'Aucun minage à récupérer.'); end if;

  if extract(epoch from (now() - s.started_at)) < s.duration_seconds then
    return jsonb_build_object('success', false, 'error', 'Le minage n''est pas encore terminé.');
  end if;

  v_end   := s.started_at + (s.duration_seconds * interval '1 second');
  v_total := public.mining_earned(s.id, now());
  select coalesce(sum(r.bonus_coins), 0) into v_bonus
    from public.machine_rentals r
   where r.user_id = p_uid and r.started_at < v_end and r.ends_at > s.started_at;

  v_gain := round(v_total)::int + v_bonus;

  update public.mining_sessions set claimed = true, claimed_at = now() where id = s.id;
  v_new := coalesce(p.coins_balance, 0) + v_gain;
  update public.profiles set coins_balance = v_new where id = p_uid;

  return jsonb_build_object('success', true, 'reward', v_gain, 'new_coins_balance', v_new);
end;
$$;
revoke all on function public.mining_claim_internal(uuid) from public, anon, authenticated;

create or replace function public.claim_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); cfg record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.mining_settings where id = 1;
  if cfg.paused then return jsonb_build_object('success', false, 'error', 'Le minage est en pause pour le moment.'); end if;
  return public.mining_claim_internal(uid);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 7) Louer une machine
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.rent_machine(p_machine_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid(); cfg record; m record; p record; v_new integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;

  select * into cfg from public.mining_settings where id = 1;
  if not cfg.enabled then return jsonb_build_object('success', false, 'error', 'Le minage est indisponible pour le moment.'); end if;
  if cfg.paused then return jsonb_build_object('success', false, 'error', 'Le minage est en pause pour le moment.'); end if;

  select * into m from public.mining_machines where id = p_machine_id and enabled;
  if not found then return jsonb_build_object('success', false, 'error', 'Machine indisponible.'); end if;

  select id, coins_balance, is_premium into p from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;
  if cfg.premium_only and not coalesce(p.is_premium, false) then
    return jsonb_build_object('success', false, 'error', 'Minage réservé aux comptes Premium.');
  end if;

  if exists (select 1 from public.machine_rentals where user_id = uid and machine_id = m.id and ends_at > now()) then
    return jsonb_build_object('success', false, 'error', 'Cette machine est déjà en location.');
  end if;
  if coalesce(p.coins_balance, 0) < m.price_coins then
    return jsonb_build_object('success', false, 'error', 'Jetons insuffisants.');
  end if;

  begin perform set_config('app.ledger_reason', 'location_machine', true); exception when others then null; end;
  v_new := coalesce(p.coins_balance, 0) - m.price_coins;
  update public.profiles set coins_balance = v_new where id = uid;

  insert into public.machine_rentals (user_id, machine_id, machine_name, art, multiplier, bonus_coins, auto_claim, price_paid, ends_at)
  values (uid, m.id, m.name, m.art, m.multiplier, m.bonus_coins, m.auto_claim, m.price_coins, now() + (m.duration_hours * interval '1 hour'));

  insert into public.notifications (user_id, title, message, link)
  values (uid, '⚙️ Machine louée', m.name || ' est en marche. Ton minage est boosté !', '/dashboard/minage');

  return jsonb_build_object('success', true, 'new_coins_balance', v_new);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 8) Pause globale : fige aussi les machines (remplace la version précédente)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_set_mining_paused(p_paused boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; v_gap interval; v_at timestamptz;
begin
  perform public.control_assert_admin();
  select * into cfg from public.mining_settings where id = 1 for update;

  if p_paused and not cfg.paused then
    update public.mining_settings set paused = true, paused_at = now(), updated_at = now() where id = 1;
  elsif not p_paused and cfg.paused then
    v_at  := coalesce(cfg.paused_at, now());
    v_gap := now() - v_at;
    update public.mining_sessions set started_at = started_at + v_gap where claimed = false;
    update public.machine_rentals r set started_at = r.started_at + v_gap, ends_at = r.ends_at + v_gap
     where r.started_at <= v_at
       and (r.ends_at > v_at or exists (select 1 from public.mining_sessions s where s.user_id = r.user_id and s.claimed = false));
    update public.mining_settings set paused = false, paused_at = null, updated_at = now() where id = 1;
  end if;

  perform public.control_log(case when p_paused then 'minage_pause' else 'minage_reprise' end, null, '{}'::jsonb);
  return jsonb_build_object('success', true, 'paused', p_paused);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 9) ADMIN : catalogue des machines
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_list_machines()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(to_jsonb(m) order by m.sort_order, m.created_at) from public.mining_machines m), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_machine(
  p_id uuid, p_art text, p_name text, p_description text, p_price integer, p_hours numeric,
  p_multiplier numeric, p_bonus integer, p_auto_claim boolean, p_enabled boolean, p_sort integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  perform public.control_assert_admin();
  if p_art not in ('rig', 'asic', 'rack', 'container', 'solar', 'cluster', 'titan') then
    return jsonb_build_object('success', false, 'error', 'Dessin invalide.');
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 40 then
    return jsonb_build_object('success', false, 'error', 'Nom : 2 à 40 caractères.');
  end if;
  if p_price is null or p_price < 0 or p_price > 10000000 then
    return jsonb_build_object('success', false, 'error', 'Prix invalide.');
  end if;
  if p_hours is null or p_hours < 0.0166 or p_hours > 8760 then
    return jsonb_build_object('success', false, 'error', 'Durée : de 1 minute à 8760 heures.');
  end if;
  if p_multiplier is null or p_multiplier < 1 or p_multiplier > 100 then
    return jsonb_build_object('success', false, 'error', 'Multiplicateur : de 1 à 100.');
  end if;
  if p_bonus is null or p_bonus < 0 or p_bonus > 1000000 then
    return jsonb_build_object('success', false, 'error', 'Bonus invalide.');
  end if;

  if p_id is null then
    insert into public.mining_machines (art, name, description, price_coins, duration_hours, multiplier, bonus_coins, auto_claim, enabled, sort_order)
    values (p_art, trim(p_name), left(coalesce(p_description, ''), 200), p_price, p_hours, p_multiplier, p_bonus, p_auto_claim, p_enabled, coalesce(p_sort, 0))
    returning id into v_id;
  else
    update public.mining_machines
       set art = p_art, name = trim(p_name), description = left(coalesce(p_description, ''), 200), price_coins = p_price,
           duration_hours = p_hours, multiplier = p_multiplier, bonus_coins = p_bonus, auto_claim = p_auto_claim,
           enabled = p_enabled, sort_order = coalesce(p_sort, 0)
     where id = p_id returning id into v_id;
    if v_id is null then return jsonb_build_object('success', false, 'error', 'Machine introuvable.'); end if;
  end if;

  perform public.control_log('minage_machine', null, jsonb_build_object('machine', trim(p_name), 'prix', p_price, 'actif', p_enabled));
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

-- Les stats admin comptent aussi les machines (remplace la version précédente)
create or replace function public.admin_get_mining()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; v_active int; v_ready int; v_paid bigint; v_users int; v_rent int; v_spent bigint; v_ref timestamptz;
begin
  perform public.control_assert_admin();
  select * into cfg from public.mining_settings where id = 1;
  v_ref := case when cfg.paused and cfg.paused_at is not null then cfg.paused_at else now() end;

  select count(*) filter (where extract(epoch from (v_ref - started_at)) <  duration_seconds),
         count(*) filter (where extract(epoch from (v_ref - started_at)) >= duration_seconds)
    into v_active, v_ready from public.mining_sessions where claimed = false;

  select coalesce(sum(reward_coins), 0), count(distinct user_id) into v_paid, v_users
    from public.mining_sessions where claimed = true;

  select count(*) filter (where ends_at > v_ref), coalesce(sum(price_paid), 0) into v_rent, v_spent from public.machine_rentals;

  return jsonb_build_object(
    'settings', to_jsonb(cfg),
    'stats', jsonb_build_object('mining', v_active, 'ready', v_ready, 'coins_paid', v_paid, 'miners', v_users,
                                'rentals_active', v_rent, 'coins_spent_on_machines', v_spent)
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 10) Tâche automatique (chaque minute) : notifications + récolte automatique
--     → chaque notification créée ici déclenche aussi la notification push (webhook sur « notifications »)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.mining_cron_tick()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; r record; v_res jsonb; v_end timestamptz;
begin
  select * into cfg from public.mining_settings where id = 1;
  if cfg.paused or not cfg.enabled then return; end if;

  -- 1) Récolte automatique (machine avec récolte auto active à la fin de la session)
  for r in
    select s.* from public.mining_sessions s
     where s.claimed = false and now() >= s.started_at + (s.duration_seconds * interval '1 second')
       and exists (select 1 from public.machine_rentals m
                    where m.user_id = s.user_id and m.auto_claim
                      and m.ends_at >= s.started_at + (s.duration_seconds * interval '1 second')
                      and m.started_at <= s.started_at + (s.duration_seconds * interval '1 second'))
  loop
    v_res := public.mining_claim_internal(r.user_id);
    if (v_res ->> 'success')::boolean then
      insert into public.notifications (user_id, title, message, link)
      values (r.user_id, '⛏️ Minage récolté automatiquement', '+' || (v_res ->> 'reward') || ' jetons ajoutés à ton solde.', '/dashboard/minage');
    end if;
  end loop;

  -- 2) Minage terminé (à récolter)
  for r in
    select s.id, s.user_id from public.mining_sessions s
     where s.claimed = false and not s.done_notified
       and now() >= s.started_at + (s.duration_seconds * interval '1 second')
  loop
    update public.mining_sessions set done_notified = true where id = r.id;
    insert into public.notifications (user_id, title, message, link)
    values (r.user_id, '⛏️ Minage terminé !', 'Ton minage est terminé : récupère tes jetons.', '/dashboard/minage');
  end loop;

  -- 3) Machine arrivée à expiration
  for r in
    select id, user_id, machine_name from public.machine_rentals where not expiry_notified and ends_at <= now()
  loop
    update public.machine_rentals set expiry_notified = true where id = r.id;
    insert into public.notifications (user_id, title, message, link)
    values (r.user_id, '⚙️ Machine expirée', 'Ta machine ' || r.machine_name || ' est arrivée à expiration. Loue-la de nouveau pour continuer à booster.', '/dashboard/minage');
  end loop;
end;
$$;
revoke all on function public.mining_cron_tick() from public, anon, authenticated;

-- Planification chaque minute (nécessite l'extension pg_cron : Supabase > Database > Extensions > pg_cron)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('xafearn-mining-tick') where exists (select 1 from cron.job where jobname = 'xafearn-mining-tick');
  perform cron.schedule('xafearn-mining-tick', '* * * * *', 'select public.mining_cron_tick()');
exception when others then
  raise notice 'pg_cron non activé (%). Active l''extension pg_cron dans Database > Extensions puis relance ce bloc.', sqlerrm;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- Droits
-- ─────────────────────────────────────────────────────────────────────
revoke all on function public.mining_earned(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.rent_machine(uuid)  from public, anon;
revoke all on function public.admin_list_machines() from public, anon;
revoke all on function public.admin_save_machine(uuid, text, text, text, integer, numeric, numeric, integer, boolean, boolean, integer) from public, anon;
grant execute on function public.rent_machine(uuid)  to authenticated;
grant execute on function public.admin_list_machines() to authenticated;
grant execute on function public.admin_save_machine(uuid, text, text, text, integer, numeric, numeric, integer, boolean, boolean, integer) to authenticated;
-- get_mining_status / claim_mining / admin_* gardent leurs droits (create or replace conserve les droits existants)
