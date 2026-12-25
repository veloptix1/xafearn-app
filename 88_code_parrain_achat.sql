-- =====================================================================
-- XAFEARN — CODE DU PARRAIN SAISI À L'ACHAT (Market)
-- Le code saisi par l'acheteur est prioritaire sur le dernier clic.
-- Mêmes garde-fous : pas son propre code, pas le vendeur, pas le même numéro de téléphone.
-- Le code valide est enregistré comme clic, pour que les statistiques le comptent.
-- À lancer après 87. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.market_resolve_code(p_listing uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_owner uuid; v_seller uuid; v_status text; v_buyer_phone text; v_aff_phone text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select seller_id, status into v_seller, v_status from public.market_listings where id = p_listing;
  if v_seller is null or v_status <> 'open' then return jsonb_build_object('success', false, 'error', 'Annonce indisponible.'); end if;
  select id into v_owner from public.profiles where referral_code = upper(trim(coalesce(p_code, '')));
  if v_owner is null then return jsonb_build_object('success', false, 'error', 'Ce code de parrain n’existe pas.'); end if;
  if v_owner = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas utiliser ton propre code.'); end if;
  if v_owner = v_seller then return jsonb_build_object('success', false, 'error', 'Le vendeur ne peut pas être son propre parrain.'); end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into v_buyer_phone from public.profiles where id = uid;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into v_aff_phone from public.profiles where id = v_owner;
  if length(coalesce(v_aff_phone, '')) >= 8 and v_aff_phone = coalesce(v_buyer_phone, '') then
    return jsonb_build_object('success', false, 'error', 'Ce code ne peut pas être utilisé avec ce compte.');
  end if;
  insert into public.market_clicks (affiliate_id, listing_id, visitor_id) values (v_owner, p_listing, uid);
  return jsonb_build_object('success', true, 'affiliate_id', v_owner);
end;
$$;

revoke all on function public.market_resolve_code(uuid, text) from public, anon;
grant execute on function public.market_resolve_code(uuid, text) to authenticated;
