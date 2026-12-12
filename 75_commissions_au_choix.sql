-- =====================================================================
-- XAFEARN — VALIDATION D'ACTIVATION : L'ADMIN CHOISIT DE DISTRIBUER OU NON LES COMMISSIONS
-- Par défaut : distribuées. Décoché : l'activation se fait, sans commission versée aux parrains.
-- À lancer après 74. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- Activation : les commissions ne sont versées que si la garde n'est pas désactivée
create or replace function public.activate_premium_account_inner(p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_price numeric; v_balance numeric; v_l1 uuid; v_l2 uuid; v_l3 uuid;
  a1 numeric; a2 numeric; a3 numeric; v_distribue numeric := 0; v_already boolean;
begin
  select coalesce(is_premium, false) into v_already from public.profiles where id = p_user_id;
  if v_already then return jsonb_build_object('success', false, 'error', 'Ton compte est déjà Premium.'); end if;

  select value::numeric into v_price from public.app_settings where key = 'activation_price';
  select coalesce((select value::numeric from public.app_settings where key = 'referral_l1_fcfa'), 800),
         coalesce((select value::numeric from public.app_settings where key = 'referral_l2_fcfa'), 500),
         coalesce((select value::numeric from public.app_settings where key = 'referral_l3_fcfa'), 200)
    into a1, a2, a3;

  select balance, referred_by into v_balance, v_l1 from public.profiles where id = p_user_id;
  if v_balance < v_price then
    return jsonb_build_object('success', false, 'error', 'Solde insuffisant. Il faut ' || v_price || ' FCFA.'); end if;

  update public.profiles set balance = balance - v_price, is_premium = true, premium_activated_at = now() where id = p_user_id;

  -- Niveau 1 (parrain direct)
  if coalesce(current_setting('xafearn.commissions', true), 'on') <> 'off' and v_l1 is not null and exists (select 1 from public.profiles where id = v_l1 and is_premium = true) then
    update public.profiles set balance = balance + a1 where id = v_l1;
    insert into public.transactions (user_id, amount, type, description) values (v_l1, a1, 'referral_l1', 'Parrainage niveau 1 (' || a1 || ' FCFA)');
    v_distribue := v_distribue + a1;

    -- Niveau 2
    select referred_by into v_l2 from public.profiles where id = v_l1;
    if v_l2 is not null and exists (select 1 from public.profiles where id = v_l2 and is_premium = true) then
      update public.profiles set balance = balance + a2 where id = v_l2;
      insert into public.transactions (user_id, amount, type, description) values (v_l2, a2, 'referral_l2', 'Parrainage niveau 2 (' || a2 || ' FCFA)');
      v_distribue := v_distribue + a2;

      -- Niveau 3
      select referred_by into v_l3 from public.profiles where id = v_l2;
      if v_l3 is not null and exists (select 1 from public.profiles where id = v_l3 and is_premium = true) then
        update public.profiles set balance = balance + a3 where id = v_l3;
        insert into public.transactions (user_id, amount, type, description) values (v_l3, a3, 'referral_l3', 'Parrainage niveau 3 (' || a3 || ' FCFA)');
        v_distribue := v_distribue + a3;
      end if;
    end if;
  end if;

  -- Le reste (frais + part gold, ou niveaux non Premium) alimente le fonds
  insert into public.reward_pool (direction, amount_fcfa, source, user_id)
  values ('in', v_price - v_distribue, 'activation_premium', p_user_id);

  perform public.bonus_release_for_referee(p_user_id);

  return jsonb_build_object('success', true, 'message', 'Compte activé. Parrainage distribué.', 'distribue', v_distribue);
end;
$$;

-- Validation admin avec le choix des commissions
drop function if exists public.admin_validate_premium_request(uuid);
create or replace function public.admin_validate_premium_request(p_id uuid, p_commissions boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record; res jsonb;
begin
  perform public.control_assert_admin();
  -- Choix de l'admin : distribuer ou non les commissions de cette activation
  perform set_config('xafearn.commissions', case when coalesce(p_commissions, true) then 'on' else 'off' end, true);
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

revoke all on function public.admin_validate_premium_request(uuid, boolean) from public, anon;
grant execute on function public.admin_validate_premium_request(uuid, boolean) to authenticated;
