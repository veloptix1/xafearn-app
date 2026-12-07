-- =====================================================================
-- XAFEARN — PAGE D'OUVERTURE CHOISIE PAR L'ADMIN
-- 'accueil' = grille des publications ; 'dashboard' = tableau de bord (valeur par défaut).
-- Seul l'admin modifie ce réglage. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

insert into public.economy_settings (key, value) values ('app_home', '{"page": "dashboard"}')
on conflict (key) do nothing;

-- Lecture pour tous les membres connectés (valeur uniquement)
create or replace function public.get_app_home()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('page', coalesce(
    (select case when value ->> 'page' = 'accueil' then 'accueil' else 'dashboard' end from public.economy_settings where key = 'app_home'),
    'dashboard'));
$$;

-- Modification : admin seulement
create or replace function public.admin_app_home_save(p_page text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p_page not in ('accueil', 'dashboard') then
    return jsonb_build_object('success', false, 'error', 'Page inconnue.'); end if;
  insert into public.economy_settings (key, value) values ('app_home', jsonb_build_object('page', p_page))
  on conflict (key) do update set value = jsonb_build_object('page', p_page), updated_at = now();
  perform public.control_log('page_accueil', null, jsonb_build_object('page', p_page));
  return jsonb_build_object('success', true);
end;
$$;

do $$
begin
  revoke all on function public.get_app_home() from public, anon;
  grant execute on function public.get_app_home() to authenticated;
  revoke all on function public.admin_app_home_save(text) from public, anon;
  grant execute on function public.admin_app_home_save(text) to authenticated;
end $$;
