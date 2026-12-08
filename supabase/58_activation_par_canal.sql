-- =====================================================================
-- XAFEARN — ACTIVATION PAR CANAL DE PAIEMENT (va dans « Activations », pas dans « Recharges »)
-- Le membre paie le canal ; la demande d'activation porte une référence XAF-ACT-…
-- À la validation admin : le montant est crédité au solde, puis l'activation et les commissions s'exécutent.
-- À lancer après 57. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.premium_activation_requests add column if not exists method text not null default 'balance';
alter table public.premium_activation_requests add column if not exists channel text;
alter table public.premium_activation_requests add column if not exists country text;
alter table public.premium_activation_requests add column if not exists network text;
alter table public.premium_activation_requests add column if not exists reference text;
create unique index if not exists premium_activation_reference on public.premium_activation_requests (reference) where reference is not null;

-- Demande d'activation payée par un canal (aucune recharge créée)
create or replace function public.request_premium_activation_payment(p_channel text, p_country text, p_network text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_price numeric; v_prem boolean; v_ref text; v_method text; v_id uuid;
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
  v_method := case when p_channel = 'canal1' then 'canal1' else 'canal2' end;

  insert into public.premium_activation_requests (user_id, amount_fcfa, method, channel, country, network, reference)
  values (uid, v_price, v_method, p_channel, p_country, coalesce(p_network, ''), v_ref) returning id into v_id;

  perform public.market_notify_admins('Activation à vérifier', 'Paiement reçu ? Réf. ' || v_ref || ' · ' || v_price || ' FCFA', '/dashboard/admin/activations');
  return jsonb_build_object('success', true, 'id', v_id, 'reference', v_ref, 'amount', v_price, 'channel', p_channel);
end;
$$;

-- Liste admin : méthode, canal, pays, réseau et référence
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
      'user_name', coalesce(nullif(p.full_name, ''), 'Membre'), 'balance', coalesce(p.balance, 0),
      'preview', public.admin_activation_preview(r.user_id)) order by r.created_at)
    from public.premium_activation_requests r left join public.profiles p on p.id = r.user_id
    where r.status = 'pending'), '[]'::jsonb);
end;
$$;

-- Validation : pour un paiement par canal, le montant est crédité au solde avant l'activation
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

  if r.method <> 'balance' then
    update public.profiles set balance = coalesce(balance, 0) + r.amount_fcfa where id = r.user_id;
    insert into public.transactions (user_id, amount, type, description)
    values (r.user_id, r.amount_fcfa, 'paiement_activation', 'Paiement d''activation reçu (' || r.reference || ')');
  end if;

  res := public.activate_premium_account_inner(r.user_id);
  if not coalesce((res ->> 'success')::boolean, false) then
    raise exception '%', coalesce(res ->> 'error', 'Activation impossible'); end if;

  update public.premium_activation_requests set status = 'validated', decided_by = auth.uid(), decided_at = now() where id = p_id;
  perform public.control_log('activation_validee', array[r.user_id], jsonb_build_object('montant', r.amount_fcfa, 'methode', r.method, 'reference', r.reference));
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['request_premium_activation_payment(text,text,text)', 'admin_list_premium_requests()', 'admin_validate_premium_request(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
