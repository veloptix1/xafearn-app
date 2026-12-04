-- =====================================================================
-- XAFEARN — SÉCURITÉ DE L'INSCRIPTION
-- Le rôle et les droits admin ne peuvent JAMAIS venir du formulaire d'inscription.
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- =====================================================================

create or replace function public.profiles_signup_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Un nouveau compte n'est jamais admin, quel que soit ce qui a été envoyé par le formulaire
  new.is_admin := false;
  if new.role is null or new.role not in ('diffuseur', 'annonceur') then
    new.role := 'diffuseur';
  end if;
  new.is_premium := false;
  new.is_banned := false;
  new.balance := 0;
  new.coins_balance := 0;
  return new;
end;
$$;
revoke all on function public.profiles_signup_guard() from public, anon, authenticated;

drop trigger if exists profiles_signup_guard on public.profiles;
create trigger profiles_signup_guard before insert on public.profiles
  for each row execute function public.profiles_signup_guard();
