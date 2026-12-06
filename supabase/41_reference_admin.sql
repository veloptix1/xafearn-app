-- =====================================================================
-- XAFEARN — RÉFÉRENCE DE PAIEMENT TRANSMISE À L'ADMIN
-- 1) À la création d'une demande, l'admin reçoit une notification avec la référence à copier.
-- 2) Le membre peut joindre le numéro de reçu SoleasPay (justificatif complémentaire).
-- À lancer APRÈS 28, 29 et 30. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.payment_requests add column if not exists user_proof text;

-- Création de la demande : notifie tous les admins avec la référence
create or replace function public.create_payment_request(p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); cfg record; v_ref text; v_id uuid; v_pending integer; v_name text;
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

  v_ref := 'XAF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.payment_requests (user_id, reference, amount_fcfa) values (uid, v_ref, p_amount) returning id into v_id;

  select coalesce(nullif(full_name, ''), 'Un membre') into v_name from public.profiles where id = uid;
  perform public.market_notify_admins('💳 Nouvelle recharge à valider',
    v_name || ' · ' || p_amount || ' FCFA · Réf. ' || v_ref || ' (copie-la dans SoleasPay pour retrouver le paiement)',
    '/dashboard/admin/recharges');
  return jsonb_build_object('success', true, 'id', v_id, 'reference', v_ref, 'amount', p_amount);
end;
$$;

-- Le membre joint le numéro de reçu SoleasPay (optionnel, sert de justificatif)
create or replace function public.submit_payment_proof(p_id uuid, p_proof text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v text := left(trim(coalesce(p_proof, '')), 120);
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if char_length(v) < 4 then return jsonb_build_object('success', false, 'error', 'Indique le numéro de reçu (au moins 4 caractères).'); end if;
  update public.payment_requests set user_proof = v
   where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  return jsonb_build_object('success', true);
end;
$$;

-- Liste admin : référence et justificatif inclus
create or replace function public.admin_list_payment_requests(p_status text default 'pending')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.reference, 'amount', r.amount_fcfa, 'status', r.status,
            'provider_transaction', r.provider_transaction, 'user_proof', r.user_proof, 'admin_note', r.admin_note,
            'created_at', r.created_at, 'user_id', r.user_id, 'user_name', coalesce(p.full_name, 'Sans nom'), 'user_email', u.email)
            order by r.created_at desc)
          from (select * from public.payment_requests where p_status = 'all' or status = p_status order by created_at desc limit 200) r
          left join public.profiles p on p.id = r.user_id
          left join auth.users u on u.id = r.user_id), '[]'::jsonb);
end;
$$;

do $$
begin
  revoke all on function public.submit_payment_proof(uuid, text) from public, anon;
  grant execute on function public.submit_payment_proof(uuid, text) to authenticated;
end $$;
