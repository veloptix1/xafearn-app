-- =====================================================================
-- XAFEARN — RÔLE DÉVELOPPEUR, MAINTENANCE, INSCRIPTIONS ACTIVABLES
-- 1) Rôle « developpeur » dans le catalogue d'équipe (attribuable depuis la tour de contrôle).
-- 2) Maintenance : tout fermé, ou seulement certaines fonctions. Message et date configurables par l'admin.
-- 3) Interrupteur des inscriptions (bloqué côté serveur, pas seulement à l'écran).
-- Admins et développeurs gardent l'accès pour vérifier avant de rouvrir.
-- À lancer après 70 ET après 38 (fonction econ_wrap). Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- ATTENTION : ne relance pas ce fichier après une modification future des fonctions listées plus bas
-- (request_withdrawal, gold_claim, request_premium_activation*, gift_post) : elles sont enveloppées une fois.
-- =====================================================================

insert into public.staff_role_catalog (role, label, description, perms, enabled) values
  ('developpeur', 'Développeur', 'Maintenance, inscriptions, suivi technique', array['overview','alerts','users_read','suspects','maintenance','logs'], true)
on conflict (role) do nothing;

create or replace function public.is_developer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_roles where user_id = auth.uid() and role = 'developpeur');
$$;
revoke all on function public.is_developer() from public, anon;
grant execute on function public.is_developer() to authenticated, anon;

insert into public.economy_settings (key, value) values
  ('maintenance', '{"enabled": false, "mode": "full", "message": "Nous faisons une mise à jour pour mieux te servir. Merci de patienter.", "reopen_at": null, "features": []}'),
  ('feat_inscriptions', '{"enabled": true}')
on conflict (key) do nothing;

-- Une fonctionnalité est bloquée si la maintenance est complète, ou si elle figure dans la liste
create or replace function public.econ_enabled(p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare m jsonb; v_on boolean;
begin
  if not (public.is_admin() or public.is_developer()) then
    m := coalesce((select value from public.economy_settings where key = 'maintenance'), '{}'::jsonb);
    if coalesce((m ->> 'enabled')::boolean, false) then
      if coalesce(m ->> 'mode', 'full') = 'full' then return false; end if;
      if m -> 'features' ? p_key then return false; end if;
    end if;
  end if;
  select coalesce((value ->> 'enabled')::boolean, true) into v_on from public.economy_settings where key = p_key;
  return coalesce(v_on, true);
end;
$$;

-- Fonctions à fermer pendant la maintenance (chacune enveloppée une seule fois)
select public.econ_wrap('request_withdrawal', 'maint_retraits');
select public.econ_wrap('gold_claim', 'maint_recuperations');
select public.econ_wrap('request_premium_activation_payment', 'maint_activations');
select public.econ_wrap('request_premium_activation', 'maint_activations');
select public.econ_wrap('gift_post', 'maint_cadeaux');

-- Lecture pour tous (même hors connexion) : état, message, et si l'utilisateur peut tout utiliser
create or replace function public.get_maintenance()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'enabled', coalesce((value ->> 'enabled')::boolean, false),
    'mode', coalesce(value ->> 'mode', 'full'),
    'message', coalesce(value ->> 'message', ''),
    'reopen_at', value ->> 'reopen_at',
    'features', coalesce(value -> 'features', '[]'::jsonb),
    'bypass', (public.is_admin() or public.is_developer()),
    'signup_open', coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'feat_inscriptions'), true))
  from public.economy_settings where key = 'maintenance';
$$;
revoke all on function public.get_maintenance() from public;
grant execute on function public.get_maintenance() to anon, authenticated;

-- Admin ou développeur : régler la maintenance et les inscriptions
create or replace function public.admin_maintenance_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_admin() or public.is_developer()) then
    return jsonb_build_object('success', false, 'error', 'Accès refusé.'); end if;
  if p ? 'maintenance' then
    insert into public.economy_settings (key, value) values ('maintenance', p -> 'maintenance')
    on conflict (key) do update set value = p -> 'maintenance', updated_at = now();
  end if;
  if p ? 'signup_open' then
    insert into public.economy_settings (key, value) values ('feat_inscriptions', jsonb_build_object('enabled', (p ->> 'signup_open')::boolean))
    on conflict (key) do update set value = jsonb_build_object('enabled', (p ->> 'signup_open')::boolean), updated_at = now();
  end if;
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_maintenance_save(jsonb) from public, anon;
grant execute on function public.admin_maintenance_save(jsonb) to authenticated;

-- Inscriptions fermées : refus côté serveur, avant la création du compte
create or replace function public.block_signup_if_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'feat_inscriptions'), true) is false then
    raise exception 'Les inscriptions sont temporairement fermées.';
  end if;
  return NEW;
end;
$$;
revoke all on function public.block_signup_if_closed() from public, anon, authenticated;
drop trigger if exists block_signup_if_closed on auth.users;
create trigger block_signup_if_closed before insert on auth.users
  for each row execute function public.block_signup_if_closed();
