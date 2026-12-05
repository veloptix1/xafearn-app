-- =====================================================================
-- XAFEARN — NETTOYAGE DE LA BASE (suppression réelle, réglée par l'admin)
-- Les données financières (paiements, retraits, grand livre, commandes Market, achats) ne sont JAMAIS supprimées ici.
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- =====================================================================

create table if not exists public.retention_settings (
  key          text primary key,
  label        text not null,
  description  text not null,
  enabled      boolean not null default false,
  days         integer not null default 30 check (days between 1 and 3650),
  last_run_at  timestamptz,
  last_deleted integer not null default 0
);
alter table public.retention_settings enable row level security;   -- accès seulement par les fonctions

insert into public.retention_settings (key, label, description, enabled, days) values
  ('notifications', 'Notifications', 'Notifications de plus de N jours', true, 7),
  ('messages', 'Messages privés', 'Messages de plus de N jours (conversations conservées)', true, 14),
  ('login_events', 'Historique de connexion', 'Connexions enregistrées de plus de N jours', true, 90),
  ('client_errors', 'Erreurs techniques', 'Erreurs de l''app de plus de N jours', true, 30),
  ('rejected_formations', 'Formations refusées', 'Formations refusées, sans vente, de plus de N jours', false, 60),
  ('market_rejected', 'Annonces Market refusées', 'Annonces refusées ou archivées, sans vente, de plus de N jours', false, 60)
on conflict (key) do nothing;

-- ── Compter (aperçu, ne supprime rien)
create or replace function public.retention_preview(p_key text, p_days integer)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare n integer := 0; v_cut timestamptz := now() - make_interval(days => p_days);
begin
  if p_key = 'notifications' then select count(*) into n from public.notifications where created_at < v_cut;
  elsif p_key = 'messages' then select count(*) into n from public.messages where created_at < v_cut;
  elsif p_key = 'login_events' then select count(*) into n from public.login_events where created_at < v_cut;
  elsif p_key = 'client_errors' then begin execute 'select count(*) from public.client_errors where created_at < $1' into n using v_cut; exception when undefined_table then n := 0; end;
  elsif p_key = 'rejected_formations' then select count(*) into n from public.series where moderation_status = 'rejected' and coalesce(sales_count, 0) = 0 and created_at < v_cut;
  elsif p_key = 'market_rejected' then select count(*) into n from public.market_listings where status in ('rejected','archived') and sales_count = 0 and updated_at < v_cut;
  end if;
  return coalesce(n, 0);
end;
$$;

-- ── Supprimer vraiment
create or replace function public.retention_purge(p_key text, p_days integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer := 0; v_cut timestamptz := now() - make_interval(days => p_days); ids uuid[];
begin
  if p_key = 'notifications' then
    delete from public.notifications where created_at < v_cut; get diagnostics n = row_count;
  elsif p_key = 'messages' then
    delete from public.messages where created_at < v_cut; get diagnostics n = row_count;
  elsif p_key = 'login_events' then
    delete from public.login_events where created_at < v_cut; get diagnostics n = row_count;
  elsif p_key = 'client_errors' then
    begin execute 'delete from public.client_errors where created_at < $1' using v_cut; get diagnostics n = row_count;
    exception when undefined_table then n := 0; end;
  elsif p_key = 'rejected_formations' then
    select coalesce(array_agg(id), '{}') into ids from public.series
     where moderation_status = 'rejected' and coalesce(sales_count, 0) = 0 and created_at < v_cut;
    delete from public.course_certificates where series_id = any(ids);
    delete from public.lesson_progress where series_id = any(ids);
    delete from public.course_reviews where series_id = any(ids);
    delete from public.series_favorites where series_id = any(ids);
    delete from public.episode_unlocks where episode_id in (select id from public.episodes where series_id = any(ids));
    delete from public.episodes where series_id = any(ids);
    delete from public.series where id = any(ids);
    n := coalesce(array_length(ids, 1), 0);
  elsif p_key = 'market_rejected' then
    select coalesce(array_agg(id), '{}') into ids from public.market_listings
     where status in ('rejected','archived') and sales_count = 0 and updated_at < v_cut;
    delete from public.market_listing_secrets where listing_id = any(ids);
    delete from public.market_listings where id = any(ids);
    n := coalesce(array_length(ids, 1), 0);
  else
    raise exception 'Nettoyage inconnu : %', p_key;
  end if;
  return n;
end;
$$;

-- ── Aperçu pour l'admin
create or replace function public.admin_retention_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'label', s.label, 'description', s.description,
           'enabled', s.enabled, 'days', s.days, 'last_run_at', s.last_run_at, 'last_deleted', s.last_deleted,
           'pending', public.retention_preview(s.key, s.days)) order by s.key)
         from public.retention_settings s), '[]'::jsonb);
end;
$$;

-- ── Enregistrer les réglages
create or replace function public.admin_retention_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare item jsonb; v_days integer;
begin
  perform public.control_assert_admin();
  for item in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    v_days := (item ->> 'days')::integer;
    if v_days is null or v_days < 1 or v_days > 3650 then
      return jsonb_build_object('success', false, 'error', 'Durée entre 1 et 3650 jours.'); end if;
    update public.retention_settings set enabled = coalesce((item ->> 'enabled')::boolean, enabled), days = v_days
     where key = item ->> 'key';
  end loop;
  perform public.control_log('nettoyage_reglages', null, p);
  return jsonb_build_object('success', true);
end;
$$;

-- ── Lancer maintenant (un type, ou tous les types activés)
create or replace function public.retention_run_one(p_key text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare s record; n integer;
begin
  select * into s from public.retention_settings where key = p_key;
  if not found then return 0; end if;
  n := public.retention_purge(s.key, s.days);
  update public.retention_settings set last_run_at = now(), last_deleted = n where key = s.key;
  return n;
end;
$$;

create or replace function public.admin_retention_run(p_key text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare s record; total integer := 0; n integer;
begin
  perform public.control_assert_admin();
  for s in select key from public.retention_settings where (p_key is null and enabled) or key = p_key loop
    n := public.retention_run_one(s.key);
    total := total + n;
  end loop;
  perform public.control_log('nettoyage_execute', null, jsonb_build_object('supprimes', total, 'type', coalesce(p_key, 'tous')));
  return jsonb_build_object('success', true, 'deleted', total);
end;
$$;

-- ── Automatique chaque nuit (sans admin connecté)
create or replace function public.retention_run_nightly()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare s record;
begin
  for s in select key from public.retention_settings where enabled loop
    perform public.retention_run_one(s.key);
  end loop;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['retention_preview(text,integer)', 'retention_purge(text,integer)', 'retention_run_one(text)',
    'retention_run_nightly()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['admin_retention_overview()', 'admin_retention_save(jsonb)', 'admin_retention_run(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('xafearn-retention') where exists (select 1 from cron.job where jobname = 'xafearn-retention');
  perform cron.schedule('xafearn-retention', '30 3 * * *', 'select public.retention_run_nightly()');
exception when others then
  raise notice 'pg_cron non activé : active-le (Database > Extensions) puis relance ce bloc. Sans lui, le nettoyage automatique ne tourne pas, mais le bouton Lancer maintenant marche.';
end $$;
