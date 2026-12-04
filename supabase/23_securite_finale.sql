-- =====================================================================
-- XAFEARN — SÉCURITÉ FINALE
-- 1) Un utilisateur ne peut plus modifier SON solde, son statut premium, son bannissement
--    directement depuis l'app (les fonctions serveur et l'admin restent autorisés).
-- 2) Le changement de mode (annonceur / diffuseur) reste possible ; seul le rôle « admin » est protégé.
-- 3) Alertes de sécurité envoyées aussi par e-mail (via la fonction « security-email »).
-- À lancer après 22. Rejouable.
-- =====================================================================

-- 1) Rôle : seul l'accès « admin » est protégé. annonceur / diffuseur restent libres.
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.is_admin is distinct from old.is_admin then
      raise exception 'Modification du statut administrateur interdite.';
    end if;
    if new.role = 'admin' or (old.role = 'admin' and new.role is distinct from old.role) then
      raise exception 'Modification du rôle administrateur interdite.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_guard() from public, anon, authenticated;

-- 2) Argent : écriture directe interdite pour les utilisateurs connectés.
--    SECURITY INVOKER : current_user vaut « authenticated » pour un appel direct depuis l'app,
--    et le propriétaire de la fonction pour les fonctions serveur (RPC) -> elles restent autorisées.
create or replace function public.profiles_money_guard()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user = 'authenticated' and not public.is_admin() then
    if new.coins_balance is distinct from old.coins_balance
       or new.balance is distinct from old.balance
       or new.is_premium is distinct from old.is_premium
       or new.is_banned is distinct from old.is_banned then
      raise exception 'Modification directe du solde ou du statut interdite.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_money_guard() from public, anon, authenticated;
drop trigger if exists profiles_money_guard on public.profiles;
create trigger profiles_money_guard before update on public.profiles
  for each row execute function public.profiles_money_guard();

-- 3) E-mail d'alerte : seulement pour les alertes de sécurité et de retrait (les préférences sont déjà gérées à la création)
create or replace function public.security_email_notify()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_secret text; v_url text;
begin
  if NEW.link = '/dashboard/profil/securite' or NEW.title like '💸 Demande de retrait%' then
    select value into v_secret from public.push_config where key = 'secret';
    select value into v_url from public.push_config where key = 'url';
    if v_secret is null or v_url is null then return NEW; end if;
    perform net.http_post(
      url     := regexp_replace(v_url, '/[^/]+$', '/security-email'),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
      body    := jsonb_build_object('user_id', NEW.user_id, 'title', NEW.title, 'message', NEW.message)
    );
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.security_email_notify() from public, anon, authenticated;
drop trigger if exists security_email_notify on public.notifications;
create trigger security_email_notify after insert on public.notifications
  for each row execute function public.security_email_notify();
