-- =====================================================================
-- XAFEARN — RÉSEAU BUSINESS : catégories, limites et contrôle total par l'admin
-- À lancer APRÈS 33 et 38. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.posts add column if not exists category text not null default 'actu';
do $$ begin
  alter table public.posts add constraint posts_category_chk check (category in ('actu', 'offre', 'besoin', 'partenariat', 'conseil'));
exception when duplicate_object then null; end $$;

insert into public.economy_settings (key, value) values
  ('reseau', '{"enabled": true, "max_posts_per_day": 5}'),
  ('reseau_cadeaux', '{"enabled": true}')
on conflict (key) do nothing;

-- Ce que l'app affiche (lisible par tous les membres connectés)
create or replace function public.get_network_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'enabled', coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'reseau'), true),
    'max_posts_per_day', coalesce((select (value ->> 'max_posts_per_day')::int from public.economy_settings where key = 'reseau'), 5),
    'gifts_enabled', coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'reseau_cadeaux'), true));
$$;
revoke all on function public.get_network_config() from public, anon;
grant execute on function public.get_network_config() to authenticated;

-- Publier : fermeture du réseau, nombre maximum par jour
create or replace function public.posts_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_max integer; v_today integer;
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'reseau'), true) is false then
    raise exception 'Le réseau est temporairement fermé.'; end if;
  v_max := coalesce((select (value ->> 'max_posts_per_day')::int from public.economy_settings where key = 'reseau'), 5);
  select count(*) into v_today from public.posts where user_id = new.user_id and created_at > now() - interval '24 hours';
  if v_today >= v_max then raise exception 'Tu as atteint la limite de % publications par jour.', v_max; end if;
  return new;
end;
$$;
revoke all on function public.posts_guard() from public, anon, authenticated;
drop trigger if exists posts_guard on public.posts;
create trigger posts_guard before insert on public.posts for each row execute function public.posts_guard();

-- Cadeaux en jetons : pause par l'admin (la fonction existante est enveloppée, sans être réécrite)
select public.econ_wrap('send_coins', 'reseau_cadeaux');

-- L'admin règle le réseau depuis Admin > Économie
create or replace function public.admin_network_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p ? 'enabled' then
    insert into public.economy_settings (key, value) values ('reseau', jsonb_build_object('enabled', (p ->> 'enabled')::boolean, 'max_posts_per_day', coalesce((p ->> 'max_posts_per_day')::int, 5)))
    on conflict (key) do update set value = public.economy_settings.value || jsonb_build_object('enabled', (p ->> 'enabled')::boolean), updated_at = now();
  end if;
  if p ? 'max_posts_per_day' then
    insert into public.economy_settings (key, value) values ('reseau', jsonb_build_object('max_posts_per_day', (p ->> 'max_posts_per_day')::int))
    on conflict (key) do update set value = public.economy_settings.value || jsonb_build_object('max_posts_per_day', (p ->> 'max_posts_per_day')::int), updated_at = now();
  end if;
  if p ? 'gifts_enabled' then
    insert into public.economy_settings (key, value) values ('reseau_cadeaux', jsonb_build_object('enabled', (p ->> 'gifts_enabled')::boolean))
    on conflict (key) do update set value = jsonb_build_object('enabled', (p ->> 'gifts_enabled')::boolean), updated_at = now();
  end if;
  perform public.control_log('reseau_reglages', null, p);
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;
revoke all on function public.admin_network_save(jsonb) from public, anon;
grant execute on function public.admin_network_save(jsonb) to authenticated;
