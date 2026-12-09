-- =====================================================================
-- XAFEARN — LEEKPAY EN MODE MANUEL (en attendant le webhook)
-- Admin : enregistre le lien de paiement LeekPay. Membre : paie via ce lien, colle la référence de son reçu.
-- Admin : vérifie le paiement dans LeekPay puis valide. En mode manuel, la validation crédite le solde.
-- À lancer après 61. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.premium_activation_requests add column if not exists manual boolean not null default false;
alter table public.premium_activation_requests add column if not exists proof text;

insert into public.app_settings (key, value) values ('leekpay_manual_link', '') on conflict (key) do nothing;

-- Lecture pour les membres : le lien (ou vide)
create or replace function public.get_leekpay_link()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value from public.app_settings where key = 'leekpay_manual_link'), '');
$$;
revoke all on function public.get_leekpay_link() from public, anon;
grant execute on function public.get_leekpay_link() to authenticated;

-- Admin : enregistrer ou retirer le lien (https uniquement)
create or replace function public.admin_set_leekpay_link(p_link text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v text := trim(coalesce(p_link, ''));
begin
  perform public.control_assert_admin();
  if v <> '' and v !~ '^https://[^\s]+$' then
    return jsonb_build_object('success', false, 'error', 'Le lien doit commencer par https://'); end if;
  update public.app_settings set value = v where key = 'leekpay_manual_link';
  if not found then insert into public.app_settings (key, value) values ('leekpay_manual_link', v); end if;
  perform public.control_log('leekpay_lien', null, jsonb_build_object('actif', v <> ''));
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_set_leekpay_link(text) from public, anon;
grant execute on function public.admin_set_leekpay_link(text) to authenticated;

-- Demande d'activation : mode manuel si le lien est enregistré
drop function if exists public.request_premium_activation_payment(text, text, text);
create or replace function public.request_premium_activation_payment(p_channel text, p_country text, p_network text, p_manual boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_price numeric; v_prem boolean; v_ref text; v_id uuid;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_channel not in ('canal1', 'canal2') then return jsonb_build_object('success', false, 'error', 'Canal inconnu.'); end if;
  if not public.payment_route_ok(p_channel, p_country, coalesce(p_network, '')) then
    return jsonb_build_object('success', false, 'error', 'Ce canal n''est pas disponible pour ce pays ou ce réseau pour le moment.'); end if;
  select coalesce(is_premium, false) into v_prem from public.profiles where id = uid;
  if v_prem then return jsonb_build_object('success', false, 'error', 'Ton compte est déjà Premium.'); end if;
  if exists (select 1 from public.premium_activation_requests where user_id = uid and status = 'pending') then
    return jsonb_build_object('success', false, 'error', 'Tu as déjà une demande d''activation en attente de validation.'); end if;
  select value::numeric into v_price from public.app_settings where key = 'activation_price';
  v_ref := 'XAF-ACT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.premium_activation_requests (user_id, amount_fcfa, method, channel, country, network, reference, manual)
  values (uid, v_price, p_channel, p_channel, p_country, coalesce(p_network, ''), v_ref, coalesce(p_manual, false)) returning id into v_id;
  perform public.market_notify_admins('Activation à vérifier', 'Réf. ' || v_ref || ' · ' || v_price || ' FCFA', '/dashboard/admin/activations');
  return jsonb_build_object('success', true, 'id', v_id, 'reference', v_ref, 'amount', v_price, 'channel', p_channel);
end;
$$;
revoke all on function public.request_premium_activation_payment(text, text, text, boolean) from public, anon;
grant execute on function public.request_premium_activation_payment(text, text, text, boolean) to authenticated;

-- Le membre colle la référence de son reçu LeekPay
create or replace function public.submit_activation_proof(p_id uuid, p_proof text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v text := left(trim(coalesce(p_proof, '')), 120);
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if char_length(v) < 4 then return jsonb_build_object('success', false, 'error', 'Indique la référence de ton reçu (au moins 4 caractères).'); end if;
  update public.premium_activation_requests set proof = v where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.submit_activation_proof(uuid, text) from public, anon;
grant execute on function public.submit_activation_proof(uuid, text) to authenticated;

-- Liste admin : ajoute la référence fournie par le membre et le mode
create or replace function public.admin_list_premium_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'user_id', r.user_id, 'amount', r.amount_fcfa, 'created_at', r.created_at,
      'method', r.method, 'channel', r.channel, 'country', r.country, 'network', r.network, 'reference', r.reference,
      'manual', r.manual, 'proof', r.proof,
      'user_name', coalesce(nullif(p.full_name, ''), 'Membre'), 'balance', coalesce(p.balance, 0),
      'preview', public.admin_activation_preview(r.user_id)) order by r.created_at)
    from public.premium_activation_requests r left join public.profiles p on p.id = r.user_id
    where r.status = 'pending'), '[]'::jsonb);
end;
$$;

-- Validation : crédite le solde pour SoleasPay et pour les paiements manuels LeekPay (pas pour LeekPay webhook)
create or replace function public.admin_validate_premium_request(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record; res jsonb;
begin
  perform public.control_assert_admin();
  select * into r from public.premium_activation_requests where id = p_id for update;
  if not found or r.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  if r.method = 'canal1' or r.manual then
    update public.profiles set balance = coalesce(balance, 0) + r.amount_fcfa where id = r.user_id;
    insert into public.transactions (user_id, amount, type, description)
    values (r.user_id, r.amount_fcfa, 'paiement_activation', 'Paiement d''activation reçu (' || r.reference || ')');
  end if;
  res := public.activate_premium_account_inner(r.user_id);
  if not coalesce((res ->> 'success')::boolean, false) then
    raise exception '%', coalesce(res ->> 'error', 'Activation impossible'); end if;
  update public.premium_activation_requests set status = 'validated', decided_by = auth.uid(), decided_at = now() where id = p_id;
  perform public.control_log('activation_validee', array[r.user_id], jsonb_build_object('montant', r.amount_fcfa, 'methode', r.method, 'manuel', r.manual, 'reference', r.reference));
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;
revoke all on function public.admin_validate_premium_request(uuid) from public, anon;
grant execute on function public.admin_validate_premium_request(uuid) to authenticated;
