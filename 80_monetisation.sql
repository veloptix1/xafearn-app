-- =====================================================================
-- XAFEARN — MONÉTISATION DE CONTENU : 5 conditions × 5 règles, tout modifiable par l'admin
-- Réglages : bouton visible à partir de N invités (10), monétisation possible à partir de M invités (20).
-- Une règle est automatique (nombre d'invités) ou validée par un admin.
-- À lancer après 79. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

insert into public.economy_settings (key, value) values
  ('monet_config', '{"button_min_invites": 10, "monetize_min_invites": 20}')
on conflict (key) do nothing;

create table if not exists public.monet_conditions (
  id       uuid primary key default gen_random_uuid(),
  position integer not null default 0,
  title    text not null,
  active   boolean not null default true
);
create table if not exists public.monet_rules (
  id          uuid primary key default gen_random_uuid(),
  condition_id uuid not null references public.monet_conditions(id) on delete cascade,
  position    integer not null default 0,
  text        text not null,
  auto_key    text check (auto_key in ('invites_min')),   -- règle calculée automatiquement
  target      integer,                                     -- seuil (vide = valeur des réglages)
  active      boolean not null default true
);
create table if not exists public.monet_rule_checks (
  user_id uuid not null,
  rule_id uuid not null references public.monet_rules(id) on delete cascade,
  ok      boolean not null default false,
  primary key (user_id, rule_id)
);
create table if not exists public.monet_accounts (
  user_id    uuid primary key,
  status     text not null default 'none' check (status in ('none', 'pending', 'approved', 'rejected')),
  note       text,
  decided_at timestamptz
);
alter table public.monet_conditions enable row level security;
alter table public.monet_rules enable row level security;
alter table public.monet_rule_checks enable row level security;
alter table public.monet_accounts enable row level security;
revoke all on public.monet_conditions, public.monet_rules, public.monet_rule_checks, public.monet_accounts from anon, authenticated;

-- Contenu de départ (modifiable ensuite par l'admin)
do $$
declare c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid;
begin
  if not exists (select 1 from public.monet_conditions) then
    insert into public.monet_conditions (position, title) values (1, 'Compte vérifié') returning id into c1;
    insert into public.monet_conditions (position, title) values (2, '20 personnes invitées') returning id into c2;
    insert into public.monet_conditions (position, title) values (3, 'Activité régulière') returning id into c3;
    insert into public.monet_conditions (position, title) values (4, 'Qualité et respect des règles') returning id into c4;
    insert into public.monet_conditions (position, title) values (5, 'Validation par l''équipe') returning id into c5;
    insert into public.monet_rules (condition_id, position, text) values
      (c1, 1, 'Numéro de téléphone renseigné et unique'),
      (c1, 2, 'Nom complet renseigné'),
      (c1, 3, 'Compte sans suspension active'),
      (c1, 4, 'Conditions d''utilisation acceptées'),
      (c1, 5, 'Aucun changement de numéro récent');
    insert into public.monet_rules (condition_id, position, text, auto_key) values
      (c2, 1, 'Personnes inscrites avec ton lien (activées ou non)', 'invites_min'),
      (c2, 2, 'Chaque invité a confirmé son numéro de téléphone', null),
      (c2, 3, 'Chaque invité s''est connecté au moins une fois', null),
      (c2, 4, 'Aucune auto-invitation', null),
      (c2, 5, 'Pas plus de 3 inscriptions par appareil ou par numéro', null);
    insert into public.monet_rules (condition_id, position, text) values
      (c3, 1, '3 publications par semaine pendant 4 semaines'),
      (c3, 2, 'Une connexion par jour sur 20 jours'),
      (c3, 3, 'Contenus originaux, sans doublons'),
      (c3, 4, 'Aucune publication retirée pour non-respect des règles'),
      (c3, 5, 'Réponses aux commentaires sur au moins 30 % des publications');
    insert into public.monet_rules (condition_id, position, text) values
      (c4, 1, 'Aucune sanction grave sur 90 jours'),
      (c4, 2, 'Au maximum 1 avertissement léger sur 90 jours'),
      (c4, 3, 'Taux de signalement sous 2 % des publications'),
      (c4, 4, 'Aucun contenu trompeur ni promesse de gain chiffrée'),
      (c4, 5, 'Signalements traités dans les délais');
    insert into public.monet_rules (condition_id, position, text) values
      (c5, 1, 'Pièce d''identité validée'),
      (c5, 2, 'Compte de retrait au nom du titulaire'),
      (c5, 3, 'Engagement signé de respecter la charte créateur'),
      (c5, 4, 'Revue du profil par un admin'),
      (c5, 5, 'Décision motivée et enregistrée, avec un recours possible');
  end if;
end $$;

-- Calcul de la situation d'un membre (utilisé par le membre et par l'admin)
create or replace function public.monet_build(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare cfg jsonb; inv integer; st text; v_mon integer;
begin
  cfg := coalesce((select value from public.economy_settings where key = 'monet_config'),
                  '{"button_min_invites": 10, "monetize_min_invites": 20}'::jsonb);
  v_mon := coalesce((cfg ->> 'monetize_min_invites')::integer, 20);
  select count(*) into inv from public.profiles where referred_by = p_user;
  select status into st from public.monet_accounts where user_id = p_user;
  return jsonb_build_object(
    'invites_total', inv,
    'button_min_invites', coalesce((cfg ->> 'button_min_invites')::integer, 10),
    'monetize_min_invites', v_mon,
    'button_visible', inv >= coalesce((cfg ->> 'button_min_invites')::integer, 10),
    'status', coalesce(st, 'none'),
    'conditions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title,
        'rules', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'text', r.text,
            'auto', r.auto_key is not null,
            'target', coalesce(r.target, case when r.auto_key = 'invites_min' then v_mon else null end),
            'current', case when r.auto_key = 'invites_min' then inv else null end,
            'ok', case
                    when r.auto_key = 'invites_min' then inv >= coalesce(r.target, v_mon)
                    else coalesce((select k.ok from public.monet_rule_checks k where k.user_id = p_user and k.rule_id = r.id), false)
                  end
          ) order by r.position)
          from public.monet_rules r where r.condition_id = c.id and r.active
        ), '[]'::jsonb)
      ) order by c.position)
      from public.monet_conditions c where c.active
    ), '[]'::jsonb)
  );
end;
$$;

-- Membre : sa situation
create or replace function public.monet_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  return public.monet_build(auth.uid()) || jsonb_build_object('success', true);
end;
$$;

-- Membre : demander la monétisation (seulement si toutes les règles sont remplies)
create or replace function public.monet_request()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v jsonb; manquantes integer;
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  v := public.monet_build(auth.uid());
  select count(*) into manquantes
  from jsonb_array_elements(v -> 'conditions') c, jsonb_array_elements(c -> 'rules') r
  where (r ->> 'ok')::boolean = false;
  if manquantes > 0 then
    return jsonb_build_object('success', false, 'error', 'Il reste ' || manquantes || ' règle(s) à remplir.');
  end if;
  insert into public.monet_accounts (user_id, status) values (auth.uid(), 'pending')
  on conflict (user_id) do update set status = case when public.monet_accounts.status = 'approved' then 'approved' else 'pending' end;
  return jsonb_build_object('success', true);
end;
$$;

-- Admin : tout lire et tout modifier
create or replace function public.admin_monet_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return jsonb_build_object(
    'config', coalesce((select value from public.economy_settings where key = 'monet_config'), '{}'::jsonb),
    'conditions', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'position', c.position, 'active', c.active,
        'rules', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text, 'position', r.position,
                 'auto_key', r.auto_key, 'target', r.target, 'active', r.active) order by r.position)
                 from public.monet_rules r where r.condition_id = c.id), '[]'::jsonb)) order by c.position)
      from public.monet_conditions c), '[]'::jsonb));
end;
$$;

create or replace function public.admin_monet_settings_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  insert into public.economy_settings (key, value) values ('monet_config', jsonb_build_object(
    'button_min_invites', coalesce((p ->> 'button_min_invites')::integer, 10),
    'monetize_min_invites', coalesce((p ->> 'monetize_min_invites')::integer, 20)))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.admin_monet_condition_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  perform public.control_assert_admin();
  if coalesce(trim(p ->> 'title'), '') = '' then return jsonb_build_object('success', false, 'error', 'Le titre est obligatoire.'); end if;
  if nullif(p ->> 'id', '') is null then
    insert into public.monet_conditions (position, title, active)
    values (coalesce((p ->> 'position')::integer, 0), trim(p ->> 'title'), coalesce((p ->> 'active')::boolean, true)) returning id into v_id;
  else
    update public.monet_conditions set title = trim(p ->> 'title'), position = coalesce((p ->> 'position')::integer, position),
      active = coalesce((p ->> 'active')::boolean, active) where id = (p ->> 'id')::uuid returning id into v_id;
  end if;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

create or replace function public.admin_monet_condition_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  delete from public.monet_conditions where id = p_id;
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.admin_monet_rule_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid; v_auto text := nullif(p ->> 'auto_key', '');
begin
  perform public.control_assert_admin();
  if coalesce(trim(p ->> 'text'), '') = '' then return jsonb_build_object('success', false, 'error', 'Le texte de la règle est obligatoire.'); end if;
  if v_auto is not null and v_auto <> 'invites_min' then return jsonb_build_object('success', false, 'error', 'Règle automatique inconnue.'); end if;
  if nullif(p ->> 'id', '') is null then
    insert into public.monet_rules (condition_id, position, text, auto_key, target, active)
    values ((p ->> 'condition_id')::uuid, coalesce((p ->> 'position')::integer, 0), trim(p ->> 'text'), v_auto,
            nullif(p ->> 'target', '')::integer, coalesce((p ->> 'active')::boolean, true)) returning id into v_id;
  else
    update public.monet_rules set text = trim(p ->> 'text'), position = coalesce((p ->> 'position')::integer, position),
      auto_key = v_auto, target = nullif(p ->> 'target', '')::integer, active = coalesce((p ->> 'active')::boolean, active)
      where id = (p ->> 'id')::uuid returning id into v_id;
  end if;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

create or replace function public.admin_monet_rule_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  delete from public.monet_rules where id = p_id;
  return jsonb_build_object('success', true);
end;
$$;

-- Admin : situation d'un membre, validation d'une règle manuelle, décision finale
create or replace function public.admin_monet_user(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return public.monet_build(p_user);
end;
$$;

create or replace function public.admin_monet_rule_check(p_user uuid, p_rule uuid, p_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  insert into public.monet_rule_checks (user_id, rule_id, ok) values (p_user, p_rule, coalesce(p_ok, false))
  on conflict (user_id, rule_id) do update set ok = excluded.ok;
  perform public.control_log('monetisation_regle', array[p_user], jsonb_build_object('regle', p_rule, 'ok', coalesce(p_ok, false)));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.admin_monet_decide(p_user uuid, p_status text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p_status not in ('none', 'approved', 'rejected') then return jsonb_build_object('success', false, 'error', 'Décision inconnue.'); end if;
  insert into public.monet_accounts (user_id, status, note, decided_at) values (p_user, p_status, p_note, now())
  on conflict (user_id) do update set status = excluded.status, note = excluded.note, decided_at = now();
  perform public.control_log('monetisation_decision', array[p_user], jsonb_build_object('statut', p_status));
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['monet_me()', 'monet_request()', 'admin_monet_list()', 'admin_monet_settings_save(jsonb)', 'admin_monet_condition_save(jsonb)',
    'admin_monet_condition_delete(uuid)', 'admin_monet_rule_save(jsonb)', 'admin_monet_rule_delete(uuid)', 'admin_monet_user(uuid)',
    'admin_monet_rule_check(uuid,uuid,boolean)', 'admin_monet_decide(uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
