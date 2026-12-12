-- =====================================================================
-- XAFEARN — ACTIVATION PREMIUM PAR L'ADMIN (fiche membre) AVEC LE CHOIX DES COMMISSIONS
-- Avant : le bouton « Activer Premium » changeait seulement le statut, sans commissions.
-- Maintenant : même règle que la validation d'une activation (le montant est crédité puis l'activation s'exécute,
-- et l'admin choisit de distribuer ou non les commissions).
-- À lancer après 75. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.admin_activate_premium(p_user uuid, p_commissions boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_price numeric; res jsonb;
begin
  perform public.control_assert_admin();
  if exists (select 1 from public.profiles where id = p_user and coalesce(is_premium, false)) then
    return jsonb_build_object('success', false, 'error', 'Ce compte est déjà Premium.');
  end if;
  select coalesce((select value::numeric from public.app_settings where key = 'activation_price'), 2200) into v_price;

  -- L'admin règle l'activation : le montant est crédité puis débité par l'activation (solde du membre inchangé)
  update public.profiles set balance = coalesce(balance, 0) + v_price where id = p_user;

  perform set_config('xafearn.commissions', case when coalesce(p_commissions, true) then 'on' else 'off' end, true);
  res := public.activate_premium_account_inner(p_user);
  if not coalesce((res ->> 'success')::boolean, false) then
    raise exception '%', coalesce(res ->> 'error', 'Activation impossible');
  end if;
  perform public.control_log('activation_admin', array[p_user],
    jsonb_build_object('commissions', coalesce(p_commissions, true), 'montant', v_price));
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

revoke all on function public.admin_activate_premium(uuid, boolean) from public, anon;
grant execute on function public.admin_activate_premium(uuid, boolean) to authenticated;
