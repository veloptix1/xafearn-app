-- =====================================================================
-- XAFEARN — RECHARGES SOLEASPAY (validation manuelle par l'admin)
-- Chaque paiement SoleasPay est tracé : référence unique, identifiant de transaction SoleasPay
-- saisi par l'admin (un même paiement ne peut créditer qu'une fois), crédit du solde FCFA.
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- =====================================================================

create table if not exists public.payment_requests (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null,
  reference            text not null unique,
  provider             text not null default 'soleaspay' check (provider in ('soleaspay')),
  amount_fcfa          integer not null check (amount_fcfa between 100 and 1000000),
  status               text not null default 'pending' check (status in ('pending','validated','rejected')),
  provider_transaction text,
  admin_note           text,
  created_at           timestamptz not null default now(),
  validated_at         timestamptz
);
create unique index if not exists payment_requests_provider_tx_uidx
  on public.payment_requests (provider_transaction) where provider_transaction is not null;
create index if not exists payment_requests_status_idx on public.payment_requests (status, created_at desc);
alter table public.payment_requests enable row level security;
drop policy if exists "payment_requests_select_own" on public.payment_requests;
create policy "payment_requests_select_own" on public.payment_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.payment_requests from anon, authenticated;

-- Réglages : clé marchand Checkout et activation (une seule ligne, admin seulement)
create table if not exists public.checkout_settings (
  id           int primary key default 1 check (id = 1),
  enabled      boolean not null default false,
  api_key      text,
  min_amount   integer not null default 100,
  max_amount   integer not null default 1000000,
  updated_at   timestamptz not null default now()
);
insert into public.checkout_settings (id) values (1) on conflict (id) do nothing;
alter table public.checkout_settings enable row level security;

-- L'app reçoit seulement ce qui sert à ouvrir la page de paiement
create or replace function public.get_checkout_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null then jsonb_build_object('enabled', false)
              else jsonb_build_object('enabled', enabled and api_key is not null, 'api_key', api_key,
                                      'min_amount', min_amount, 'max_amount', max_amount) end
  from public.checkout_settings where id = 1;
$$;

-- L'utilisateur déclare un paiement : on crée la référence (utilisée comme orderId côté SoleasPay)
create or replace function public.create_payment_request(p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); cfg record; v_ref text; v_id uuid; v_pending integer;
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
  return jsonb_build_object('success', true, 'id', v_id, 'reference', v_ref, 'amount', p_amount);
end;
$$;

-- Admin : liste des demandes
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
            'provider_transaction', r.provider_transaction, 'admin_note', r.admin_note, 'created_at', r.created_at,
            'user_id', r.user_id, 'user_name', coalesce(p.full_name, 'Sans nom'), 'user_email', u.email) order by r.created_at desc)
          from (select * from public.payment_requests where p_status = 'all' or status = p_status order by created_at desc limit 200) r
          left join public.profiles p on p.id = r.user_id
          left join auth.users u on u.id = r.user_id), '[]'::jsonb);
end;
$$;

-- Admin : valider après avoir vérifié le paiement dans SoleasPay (crédit unique)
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

  begin perform set_config('app.ledger_reason', 'recharge_soleaspay', true); exception when others then null; end;
  update public.profiles set balance = coalesce(balance, 0) + r.amount_fcfa where id = r.user_id;
  update public.payment_requests set status = 'validated', provider_transaction = v_tx, admin_note = left(nullif(trim(coalesce(p_note, '')), ''), 300), validated_at = now() where id = p_id;
  insert into public.notifications (user_id, title, message, link)
  values (r.user_id, '✅ Recharge validée', '+' || r.amount_fcfa || ' FCFA ont été ajoutés à ton solde (réf. ' || r.reference || ').', '/dashboard/jetons/acheter');
  perform public.control_log('recharge_valide', null, jsonb_build_object('reference', r.reference, 'montant', r.amount_fcfa));
  return jsonb_build_object('success', true);
end;
$$;

-- Admin : refuser
create or replace function public.admin_reject_payment_request(p_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  perform public.control_assert_admin();
  select * into r from public.payment_requests where id = p_id for update;
  if not found or r.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  update public.payment_requests set status = 'rejected', admin_note = left(nullif(trim(coalesce(p_reason, '')), ''), 300), validated_at = now() where id = p_id;
  insert into public.notifications (user_id, title, message, link)
  values (r.user_id, '❌ Recharge non validée', 'Ta recharge ' || r.reference || ' n''a pas pu être validée' || coalesce(' : ' || nullif(trim(coalesce(p_reason, '')), ''), '') || '. Contacte le support si besoin.', '/dashboard/jetons/acheter');
  perform public.control_log('recharge_refusee', null, jsonb_build_object('reference', r.reference));
  return jsonb_build_object('success', true);
end;
$$;

-- Admin : réglages du paiement SoleasPay
create or replace function public.admin_save_checkout_settings(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_key text := nullif(trim(coalesce(p ->> 'api_key', '')), '');
begin
  perform public.control_assert_admin();
  if v_key is not null and length(v_key) < 8 then return jsonb_build_object('success', false, 'error', 'Clé trop courte.'); end if;
  update public.checkout_settings set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    api_key = case when p ? 'api_key' then v_key else api_key end,
    min_amount = coalesce((p ->> 'min_amount')::int, min_amount),
    max_amount = coalesce((p ->> 'max_amount')::int, max_amount),
    updated_at = now()
  where id = 1;
  perform public.control_log('checkout_reglages', null, jsonb_build_object('actif', coalesce((p ->> 'enabled')::boolean, false)));
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['get_checkout_config()', 'create_payment_request(integer)', 'admin_list_payment_requests(text)',
    'admin_validate_payment_request(uuid,text,text)', 'admin_reject_payment_request(uuid,text)', 'admin_save_checkout_settings(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
