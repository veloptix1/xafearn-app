-- =====================================================================
-- XAFEARN — MONÉTISATION BRANCHÉE SUR LES VRAIES DONNÉES
-- Les règles automatiques lisent maintenant : téléphone, nom, suspension, téléphone confirmé des invités,
-- connexion des invités, publications des 28 derniers jours. Les autres restent validées par un admin.
-- À lancer après 81. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.monet_rules drop constraint if exists monet_rules_auto_key_check;
alter table public.monet_rules add constraint monet_rules_auto_key_check check (auto_key in (
  'invites_min', 'phone_set', 'name_set', 'not_banned', 'invitees_phone', 'invitees_logged', 'posts_28d'));

-- Valeur et validation d'une règle automatique, à partir des vraies données
create or replace function public.monet_auto(p_user uuid, p_key text, p_target integer, p_default integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_cur integer := 0; v_tgt integer := coalesce(p_target, p_default); v_ok boolean := false; pr record;
begin
  select * into pr from public.profiles where id = p_user;
  if p_key = 'invites_min' then
    select count(*) into v_cur from public.profiles where referred_by = p_user;
    v_ok := v_cur >= v_tgt;
  elsif p_key = 'phone_set' then
    v_ok := coalesce(length(regexp_replace(coalesce(pr.phone, ''), '\D', '', 'g')), 0) >= 8;
    v_cur := case when v_ok then 1 else 0 end; v_tgt := 1;
  elsif p_key = 'name_set' then
    v_ok := char_length(trim(coalesce(pr.full_name, ''))) >= 3;
    v_cur := case when v_ok then 1 else 0 end; v_tgt := 1;
  elsif p_key = 'not_banned' then
    v_ok := not coalesce(pr.is_banned, false);
    v_cur := case when v_ok then 1 else 0 end; v_tgt := 1;
  elsif p_key = 'invitees_phone' then
    select count(*) into v_cur from public.profiles where referred_by = p_user
      and length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) >= 8;
    v_ok := v_cur >= v_tgt;
  elsif p_key = 'invitees_logged' then
    select count(*) into v_cur from public.profiles p join auth.users u on u.id = p.id
      where p.referred_by = p_user and u.last_sign_in_at is not null;
    v_ok := v_cur >= v_tgt;
  elsif p_key = 'posts_28d' then
    v_tgt := coalesce(p_target, 12);
    select count(*) into v_cur from public.posts where user_id = p_user and created_at > now() - interval '28 days';
    v_ok := v_cur >= v_tgt;
  end if;
  return jsonb_build_object('ok', v_ok, 'current', v_cur, 'target', v_tgt);
end;
$$;

-- Situation d'un membre : règles automatiques calculées, règles manuelles validées par un admin
create or replace function public.monet_build(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare cfg jsonb; inv integer; st text; v_mon integer; v_btn integer;
begin
  cfg := coalesce((select value from public.economy_settings where key = 'monet_config'),
                  '{"button_min_invites": 10, "monetize_min_invites": 20}'::jsonb);
  v_mon := coalesce((cfg ->> 'monetize_min_invites')::integer, 20);
  v_btn := coalesce((cfg ->> 'button_min_invites')::integer, 10);
  select count(*) into inv from public.profiles where referred_by = p_user;
  select status into st from public.monet_accounts where user_id = p_user;
  return jsonb_build_object(
    'invites_total', inv,
    'button_min_invites', v_btn,
    'monetize_min_invites', v_mon,
    'button_visible', inv >= v_btn,
    'status', coalesce(st, 'none'),
    'conditions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title,
        'rules', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'text', r.text,
            'auto', r.auto_key is not null,
            'target', case when r.auto_key is not null then (monet_auto(p_user, r.auto_key, r.target, v_mon) ->> 'target')::int else null end,
            'current', case when r.auto_key is not null then (monet_auto(p_user, r.auto_key, r.target, v_mon) ->> 'current')::int else null end,
            'ok', case when r.auto_key is not null then (monet_auto(p_user, r.auto_key, r.target, v_mon) ->> 'ok')::boolean
                       else coalesce((select k.ok from public.monet_rule_checks k where k.user_id = p_user and k.rule_id = r.id), false) end
          ) order by r.position)
          from public.monet_rules r where r.condition_id = c.id and r.active
        ), '[]'::jsonb)
      ) order by c.position)
      from public.monet_conditions c where c.active
    ), '[]'::jsonb)
  );
end;
$$;

-- Admin : accepter les règles automatiques reconnues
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
  if v_auto is not null and v_auto not in ('invites_min', 'phone_set', 'name_set', 'not_banned', 'invitees_phone', 'invitees_logged', 'posts_28d') then
    return jsonb_build_object('success', false, 'error', 'Règle automatique inconnue.'); end if;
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

-- Lier les règles de départ à leurs vérifications automatiques (sans écraser ce que l'admin a déjà changé)
update public.monet_rules r set auto_key = 'phone_set'
  from public.monet_conditions c where r.condition_id = c.id and c.title = 'Compte vérifié' and r.position = 1 and r.auto_key is null;
update public.monet_rules r set auto_key = 'name_set'
  from public.monet_conditions c where r.condition_id = c.id and c.title = 'Compte vérifié' and r.position = 2 and r.auto_key is null;
update public.monet_rules r set auto_key = 'not_banned'
  from public.monet_conditions c where r.condition_id = c.id and c.title = 'Compte vérifié' and r.position = 3 and r.auto_key is null;
update public.monet_rules r set auto_key = 'invitees_phone'
  from public.monet_conditions c where r.condition_id = c.id and c.title like '20 personnes%' and r.position = 2 and r.auto_key is null;
update public.monet_rules r set auto_key = 'invitees_logged'
  from public.monet_conditions c where r.condition_id = c.id and c.title like '20 personnes%' and r.position = 3 and r.auto_key is null;
update public.monet_rules r set auto_key = 'posts_28d', target = 12
  from public.monet_conditions c where r.condition_id = c.id and c.title = 'Activité régulière' and r.position = 1 and r.auto_key is null;

do $$
declare f text;
begin
  foreach f in array array['monet_auto(uuid,text,integer,integer)', 'monet_build(uuid)', 'admin_monet_rule_save(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
