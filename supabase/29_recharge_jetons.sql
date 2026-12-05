-- =====================================================================
-- XAFEARN — RECHARGES SOLEASPAY EN JETONS
-- Le montant payé est converti en jetons côté serveur (taux des réglages), puis crédité sur coins_balance.
-- À lancer APRÈS 28. Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- =====================================================================

alter table public.payment_requests add column if not exists coins integer not null default 0 check (coins >= 0);

-- Le nombre de jetons est calculé ici, jamais envoyé par l'app
create or replace function public.create_payment_request(p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); cfg record; v_ref text; v_id uuid; v_pending integer; v_coins integer; v_per_1000 numeric;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.checkout_settings where id = 1;
  if not cfg.enabled or cfg.api_key is null then
    return jsonb_build_object('success', false, 'error', 'Le paiement par SoleasPay est indisponible pour le moment.'); end if;
  if p_amount is null or p_amount < cfg.min_amount or p_amount > cfg.max_amount then
    return jsonb_build_object('success', false, 'error', 'Montant entre ' || cfg.min_amount || ' et ' || cfg.max_amount || ' FCFA.'); end if;
  select count(*) into v_pending from public.payment_requests where user_id = uid and status = 'pending';
  if v_pending >= 5 then
    return jsonb_build_object('success', false, 'error', 'Tu as déjà 5 paiements en attente de validation. Patiente avant d''en créer un autre.'); end if;

  v_per_1000 := coalesce((public.get_coin_rates() ->> 'coins_per_1000_fcfa')::numeric, 300);
  v_coins := floor((p_amount / 1000.0) * v_per_1000)::integer;
  if v_coins < 1 then return jsonb_build_object('success', false, 'error', 'Montant trop faible pour obtenir des jetons.'); end if;

  v_ref := 'XAF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.payment_requests (user_id, reference, amount_fcfa, coins) values (uid, v_ref, p_amount, v_coins) returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id, 'reference', v_ref, 'amount', p_amount, 'coins', v_coins);
end;
$$;

-- Validation admin : crédit en JETONS (une seule fois)
create or replace function public.admin_validate_payment_request(p_id uuid, p_provider_tx text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record; v_tx text := nullif(trim(coalesce(p_provider_tx, '')), '');
begin
  perform public.control_assert_admin();
  if v_tx is null or length(v_tx) < 4 or length(v_tx) > 120 then
    return jsonb_build_object('success', false, 'error', 'Saisis l''identifiant de transaction SoleasPay (vérifié dans ton tableau de bord).'); end if;
  select * into r from public.payment_requests where id = p_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Demande introuvable.'); end if;
  if r.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Cette demande a déjà été traitée.'); end if;
  if exists (select 1 from public.payment_requests where provider_transaction = v_tx) then
    return jsonb_build_object('success', false, 'error', 'Cette transaction SoleasPay a déjà été utilisée pour une autre demande.'); end if;
  if r.coins < 1 then return jsonb_build_object('success', false, 'error', 'Demande sans jetons : refuse-la et demande une nouvelle recharge.'); end if;

  begin perform set_config('app.ledger_reason', 'recharge_soleaspay', true); exception when others then null; end;
  update public.profiles set coins_balance = coalesce(coins_balance, 0) + r.coins where id = r.user_id;
  update public.payment_requests set status = 'validated', provider_transaction = v_tx,
         admin_note = left(nullif(trim(coalesce(p_note, '')), ''), 300), validated_at = now() where id = p_id;
  insert into public.notifications (user_id, title, message, link)
  values (r.user_id, '✅ Recharge validée', '+' || r.coins || ' jetons ont été ajoutés à ton compte (réf. ' || r.reference || ').', '/dashboard/jetons/acheter');
  perform public.control_log('recharge_valide', null, jsonb_build_object('reference', r.reference, 'jetons', r.coins, 'montant', r.amount_fcfa));
  return jsonb_build_object('success', true, 'coins', r.coins);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['create_payment_request(integer)', 'admin_validate_payment_request(uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
