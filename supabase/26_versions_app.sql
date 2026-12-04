-- =====================================================================
-- XAFEARN — VERSIONS DE L'APP ANDROID : téléchargement et mise à jour obligatoire
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- Le lien d'APK doit pointer vers une version publiée de TON dépôt GitHub (protection contre les liens piégés).
-- =====================================================================

create table if not exists public.app_versions (
  id           uuid primary key default gen_random_uuid(),
  build        integer not null unique check (build > 0),
  version_name text not null default '1.0' check (char_length(version_name) <= 20),
  apk_url      text not null check (apk_url ~ '^https://github\.com/veloptix1/xafearn-app/releases/'),
  changelog    text not null default '' check (char_length(changelog) <= 2000),
  min_build    integer not null default 0 check (min_build >= 0),
  published    boolean not null default false,
  published_at timestamptz,
  created_at   timestamptz not null default now()
);
alter table public.app_versions enable row level security;
drop policy if exists "versions_select_published" on public.app_versions;
create policy "versions_select_published" on public.app_versions for select to anon, authenticated using (published);
revoke insert, update, delete on public.app_versions from anon, authenticated;
grant select on public.app_versions to anon, authenticated;   -- la règle RLS ne laisse voir que les versions publiées

-- Dernière version publiée (lisible même sans connexion, pour la page de téléchargement)
create or replace function public.get_latest_app_version()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select jsonb_build_object('build', build, 'version_name', version_name, 'apk_url', apk_url,
                          'changelog', changelog, 'min_build', min_build, 'published_at', published_at)
                     from public.app_versions where published order by build desc limit 1), 'null'::jsonb);
$$;

create or replace function public.admin_list_app_versions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(to_jsonb(v) order by v.build desc) from public.app_versions v), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_app_version(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_build integer; v_url text; v_pub boolean;
begin
  perform public.control_assert_admin();
  v_build := (p ->> 'build')::int;
  v_url   := trim(coalesce(p ->> 'apk_url', ''));
  v_pub   := coalesce((p ->> 'published')::boolean, false);
  if v_build is null or v_build < 1 then return jsonb_build_object('success', false, 'error', 'Numéro de build invalide.'); end if;
  if v_url !~ '^https://github\.com/veloptix1/xafearn-app/releases/' then
    return jsonb_build_object('success', false, 'error', 'Le lien doit être une version de ton dépôt GitHub (https://github.com/veloptix1/xafearn-app/releases/...).');
  end if;
  insert into public.app_versions (build, version_name, apk_url, changelog, min_build, published, published_at)
  values (v_build, coalesce(nullif(p ->> 'version_name', ''), '1.0'), v_url, coalesce(p ->> 'changelog', ''),
          coalesce((p ->> 'min_build')::int, 0), v_pub, case when v_pub then now() end)
  on conflict (build) do update set
    version_name = excluded.version_name, apk_url = excluded.apk_url, changelog = excluded.changelog,
    min_build = excluded.min_build, published = excluded.published,
    published_at = case when excluded.published and app_versions.published_at is null then now()
                        when not excluded.published then null else app_versions.published_at end;

  -- prévenir les utilisateurs quand une version est publiée
  if v_pub then
    insert into public.notifications (user_id, title, message, link)
    select p2.id,
           case when coalesce((p ->> 'min_build')::int, 0) > 0 and (select count(*) from public.app_versions) >= 1 then '⬆️ Mise à jour obligatoire' else '⬆️ Nouvelle version disponible' end,
           'XAFEARN ' || coalesce(nullif(p ->> 'version_name', ''), '1.0') || ' (build ' || v_build || ') est disponible. Télécharge-la depuis la page de téléchargement.',
           '/telecharger'
      from public.profiles p2;
  end if;
  perform public.control_log('app_version', null, jsonb_build_object('build', v_build, 'publiee', v_pub));
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['get_latest_app_version()', 'admin_list_app_versions()', 'admin_save_app_version(jsonb)'] loop
    execute format('revoke all on function public.%s from public', f);
  end loop;
  grant execute on function public.get_latest_app_version() to anon, authenticated;
  grant execute on function public.admin_list_app_versions() to authenticated;
  grant execute on function public.admin_save_app_version(jsonb) to authenticated;
end $$;
