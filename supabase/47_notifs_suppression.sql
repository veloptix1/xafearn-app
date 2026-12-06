-- =====================================================================
-- XAFEARN — NOTIFICATIONS DES NOUVELLES PUBLICATIONS + SUPPRESSION DÉFINITIVE DE CONTENUS
-- Jamais touchées : profils, soldes, transactions, paiements, bonus, fonds, grand livre.
-- À lancer après 46 et 31. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- 1) Réglages : notifier les nouvelles publications
insert into public.economy_settings (key, value) values
  ('reseau_notif', '{"enabled": true, "active_days": 30, "min_gap_minutes": 10}')
on conflict (key) do nothing;

create table if not exists public.post_notify_log (
  user_id uuid primary key,
  last_at timestamptz not null default now()
);
alter table public.post_notify_log enable row level security;
revoke all on public.post_notify_log from authenticated, anon;

-- Chaque nouvelle publication notifie les membres actifs récemment (anti-spam : une fois par auteur et par intervalle)
create or replace function public.notify_new_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare cfg jsonb; v_days integer; v_gap integer; v_name text; v_ok boolean;
begin
  cfg := public.econ_get('reseau_notif');
  if coalesce((cfg ->> 'enabled')::boolean, true) is false then return null; end if;
  v_days := coalesce((cfg ->> 'active_days')::int, 30);
  v_gap := coalesce((cfg ->> 'min_gap_minutes')::int, 10);

  insert into public.post_notify_log (user_id, last_at) values (NEW.user_id, now())
  on conflict (user_id) do update set last_at = now()
    where public.post_notify_log.last_at < now() - make_interval(mins => v_gap)
  returning true into v_ok;
  if v_ok is null then return null; end if;

  select coalesce(nullif(full_name, ''), 'Un membre') into v_name from public.profiles where id = NEW.user_id;
  insert into public.notifications (user_id, title, message, link)
  select p.id, 'Nouvelle publication',
         v_name || ' a publié : ' || left(coalesce(NEW.text_content, 'un nouveau contenu'), 60),
         '/fil#' || NEW.id
    from public.profiles p
   where p.id <> NEW.user_id
     and exists (select 1 from public.user_presence up where up.user_id = p.id and up.last_seen > now() - make_interval(days => v_days));
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.notify_new_post() from public, anon, authenticated;
drop trigger if exists notify_new_post on public.posts;
create trigger notify_new_post after insert on public.posts
  for each row execute function public.notify_new_post();

-- 2) Aperçu de ce qui peut être supprimé définitivement (ne supprime rien)
create or replace function public.admin_purge_preview(p_days integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_cut timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 0), 0));
begin
  perform public.control_assert_admin();
  return jsonb_build_object(
    'preuves_refusees', (select count(*) from public.ad_submissions where status = 'rejected' and created_at < v_cut)
                      + (select count(*) from public.task_submissions where status = 'rejected' and created_at < v_cut),
    'taches_terminees', (select count(*) from public.tasks t where t.status in ('ended', 'expired', 'archived', 'unfunded') and t.created_at < v_cut
                          and not exists (select 1 from public.task_submissions s where s.task_id = t.id)),
    'formations_refusees', (select count(*) from public.series where moderation_status = 'rejected' and coalesce(sales_count, 0) = 0 and created_at < v_cut),
    'annonces_refusees', (select count(*) from public.market_listings where status in ('rejected', 'archived') and sales_count = 0 and updated_at < v_cut));
end;
$$;

-- 3) Suppression définitive d'un type de contenu (jamais de données utilisateur)
create or replace function public.admin_purge(p_kind text, p_days integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_cut timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 0), 0)); n integer := 0; ids uuid[];
begin
  perform public.control_assert_admin();
  if p_kind = 'preuves_refusees' then
    delete from public.ad_submissions where status = 'rejected' and created_at < v_cut;
    get diagnostics n = row_count;
    delete from public.task_submissions where status = 'rejected' and created_at < v_cut;
    n := n + (select 0);
  elsif p_kind = 'taches_terminees' then
    select coalesce(array_agg(t.id), '{}') into ids from public.tasks t
     where t.status in ('ended', 'expired', 'archived', 'unfunded') and t.created_at < v_cut
       and not exists (select 1 from public.task_submissions s where s.task_id = t.id);
    delete from public.tasks where id = any(ids);
    n := coalesce(array_length(ids, 1), 0);
  elsif p_kind = 'formations_refusees' then
    n := (public.retention_purge('rejected_formations', greatest(coalesce(p_days, 0), 0)));
  elsif p_kind = 'annonces_refusees' then
    n := (public.retention_purge('market_rejected', greatest(coalesce(p_days, 0), 0)));
  else
    return jsonb_build_object('success', false, 'error', 'Type inconnu.');
  end if;
  perform public.control_log('suppression_definitive', null, jsonb_build_object('type', p_kind, 'nombre', n, 'plus_vieux_que_jours', p_days));
  return jsonb_build_object('success', true, 'deleted', n);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_purge_preview(integer)', 'admin_purge(text,integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Enregistrer les réglages des notifications de publications (admin seulement)
create or replace function public.admin_notif_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  insert into public.economy_settings (key, value) values ('reseau_notif', jsonb_build_object(
      'enabled', coalesce((p ->> 'enabled')::boolean, true),
      'active_days', greatest(coalesce((p ->> 'active_days')::int, 30), 1),
      'min_gap_minutes', 10))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public.control_log('notifications_publications', null, p);
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;
revoke all on function public.admin_notif_save(jsonb) from public, anon;
grant execute on function public.admin_notif_save(jsonb) to authenticated;
