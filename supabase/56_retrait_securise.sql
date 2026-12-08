-- =====================================================================
-- XAFEARN — RETRAIT SÉCURISÉ
-- Retirable = gains de filleuls, paliers récupérés (jamais l'argent en attente), plafonné au solde.
-- Le montant est bloqué à la demande ; l'admin paie puis marque « payé », ou refuse (remboursement).
-- Garde-fous : téléphone renseigné et unique, compte ancien de N heures, minimum, une demande à la fois.
-- À lancer après 55. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

insert into public.app_settings (key, value) values
  ('withdraw_min_fcfa', '2000'),
  ('withdraw_min_account_hours', '72')
on conflict (key) do nothing;

create table if not exists public.withdrawal_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  amount      numeric not null check (amount > 0),
  status      text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  note        text,
  decided_by  uuid,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists withdrawal_one_pending on public.withdrawal_requests (user_id) where status = 'pending';
alter table public.withdrawal_requests enable row level security;
drop policy if exists "withdrawal_select" on public.withdrawal_requests;
create policy "withdrawal_select" on public.withdrawal_requests for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.withdrawal_requests from anon, authenticated;

-- Montant retirable : gains reçus, moins ce qui a déjà été demandé, plafonné au solde
create or replace function public.retirable_amount(p_user uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, least(
    coalesce((select balance from public.profiles where id = p_user), 0),
    coalesce((select sum(amount) from public.transactions
               where user_id = p_user and type in ('referral_l1', 'referral_l2', 'referral_l3', 'palier_gold')), 0)
    - coalesce((select sum(amount) from public.withdrawal_requests
               where user_id = p_user and status in ('pending', 'paid')), 0)));
$$;
revoke all on function public.retirable_amount(uuid) from public, anon, authenticated;

-- Demande de retrait
create or replace function public.request_withdrawal(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); p record; v_min numeric; v_hours integer; v_ret numeric; v_dupes integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  perform 1 from public.profiles where id = uid for update;
  select * into p from public.profiles where id = uid;

  if coalesce(trim(p.phone), '') = '' then
    return jsonb_build_object('success', false, 'error', 'Ajoute ton numéro de téléphone avant de retirer.'); end if;

  select count(*) into v_dupes from public.profiles where phone = p.phone and id <> uid;
  if v_dupes > 0 then
    return jsonb_build_object('success', false, 'error', 'Ce numéro est déjà utilisé par un autre compte. Contacte le support.'); end if;

  select coalesce((select value::int from public.app_settings where key = 'withdraw_min_account_hours'), 72) into v_hours;
  if p.created_at > now() - make_interval(hours => v_hours) then
    return jsonb_build_object('success', false, 'error', 'Ton compte est trop récent pour retirer. Réessaie plus tard.'); end if;

  select coalesce((select value::numeric from public.app_settings where key = 'withdraw_min_fcfa'), 2000) into v_min;
  if p_amount is null or p_amount < v_min then
    return jsonb_build_object('success', false, 'error', 'Le retrait minimum est de ' || v_min || ' FCFA.'); end if;

  if exists (select 1 from public.withdrawal_requests where user_id = uid and status = 'pending') then
    return jsonb_build_object('success', false, 'error', 'Tu as déjà une demande de retrait en cours.'); end if;

  v_ret := public.retirable_amount(uid);
  if p_amount > v_ret then
    return jsonb_build_object('success', false, 'error', 'Montant retirable : ' || floor(v_ret) || ' FCFA.'); end if;

  -- Blocage immédiat du montant
  update public.profiles set balance = balance - p_amount where id = uid;
  insert into public.withdrawal_requests (user_id, amount) values (uid, p_amount);
  insert into public.transactions (user_id, amount, type, description) values (uid, -p_amount, 'retrait_bloque', 'Demande de retrait');
  return jsonb_build_object('success', true, 'message', 'Demande envoyée. Le montant est bloqué jusqu''au traitement.');
end;
$$;

-- Admin : liste et décision
create or replace function public.admin_list_withdrawals(p_status text default 'pending')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'amount', w.amount, 'status', w.status, 'created_at', w.created_at,
      'user_name', coalesce(nullif(p.full_name, ''), 'Membre'), 'phone', p.phone)
      order by w.created_at)
    from public.withdrawal_requests w join public.profiles p on p.id = w.user_id
    where p_status = 'all' or w.status = p_status), '[]'::jsonb);
end;
$$;

create or replace function public.admin_decide_withdrawal(p_id uuid, p_action text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare w record;
begin
  perform public.control_assert_admin();
  if p_action not in ('paid', 'rejected') then return jsonb_build_object('success', false, 'error', 'Action inconnue.'); end if;
  select * into w from public.withdrawal_requests where id = p_id for update;
  if not found or w.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;

  update public.withdrawal_requests set status = p_action, note = left(nullif(trim(coalesce(p_note, '')), ''), 300),
         decided_by = auth.uid(), decided_at = now() where id = p_id;

  if p_action = 'rejected' then
    update public.profiles set balance = balance + w.amount where id = w.user_id;
    insert into public.transactions (user_id, amount, type, description) values (w.user_id, w.amount, 'retrait_rembourse', 'Retrait refusé, montant rendu');
    insert into public.notifications (user_id, title, message, link)
    values (w.user_id, 'Retrait non validé', 'Ta demande de ' || w.amount || ' FCFA n''a pas été validée. Le montant est rendu à ton solde.', '/dashboard/mon-lien');
  else
    insert into public.notifications (user_id, title, message, link)
    values (w.user_id, 'Retrait envoyé', 'Ton retrait de ' || w.amount || ' FCFA a été envoyé.', '/dashboard/mon-lien');
  end if;
  perform public.control_log('retrait', array[w.user_id], jsonb_build_object('montant', w.amount, 'decision', p_action));
  return jsonb_build_object('success', true);
end;
$$;

-- Paliers : la récupération exige aussi un téléphone renseigné
create or replace function public.gold_claim(p_tier integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); t record; v_count integer; v_bal numeric; v_phone text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  perform 1 from public.profiles where id = uid for update;
  select phone into v_phone from public.profiles where id = uid;
  if coalesce(trim(v_phone), '') = '' then
    return jsonb_build_object('success', false, 'error', 'Ajoute ton numéro de téléphone pour récupérer tes gains.'); end if;

  select * into t from public.gold_tiers where num = p_tier;
  if not found then return jsonb_build_object('success', false, 'error', 'Palier inconnu.'); end if;
  v_count := public.gold_direct_count(uid);
  if v_count < t.threshold then
    return jsonb_build_object('success', false, 'error', 'Palier non atteint : il te manque ' || (t.threshold - v_count) || ' filleul(s) direct(s) Premium.'); end if;
  if exists (select 1 from public.gold_payouts where user_id = uid and tier_num = t.num) then
    return jsonb_build_object('success', false, 'error', 'Ce palier a déjà été récupéré.'); end if;

  perform pg_advisory_xact_lock(hashtext('reward_pool'));
  if public.reward_pool_balance() < t.reward then
    return jsonb_build_object('success', false, 'error', 'Gain en attente de financement. Réessaie plus tard.'); end if;

  insert into public.gold_payouts (user_id, tier_num, amount) values (uid, t.num, t.reward);
  update public.profiles set balance = coalesce(balance, 0) + t.reward where id = uid returning balance into v_bal;
  insert into public.reward_pool (direction, amount_fcfa, source, user_id) values ('out', t.reward, 'palier_gold', uid);
  insert into public.transactions (user_id, amount, type, description) values (uid, t.reward, 'palier_gold', 'Palier ' || t.name || ' récupéré');
  insert into public.notifications (user_id, title, message, link)
  values (uid, 'Palier ' || t.name || ' récupéré', t.reward || ' FCFA ajoutés à ton solde.', '/dashboard/bonus');
  return jsonb_build_object('success', true, 'amount', t.reward, 'new_balance', v_bal);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['request_withdrawal(numeric)', 'admin_list_withdrawals(text)', 'admin_decide_withdrawal(uuid,text,text)', 'gold_claim(integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Informations de retrait pour le membre (montant retirable, demande en cours, conditions)
create or replace function public.my_withdrawal_info()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); p record; v_min numeric; v_hours integer; v_pending record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into p from public.profiles where id = uid;
  select coalesce((select value::numeric from public.app_settings where key = 'withdraw_min_fcfa'), 2000) into v_min;
  select coalesce((select value::int from public.app_settings where key = 'withdraw_min_account_hours'), 72) into v_hours;
  select id, amount, status, created_at into v_pending from public.withdrawal_requests where user_id = uid and status = 'pending';
  return jsonb_build_object('success', true,
    'retirable', floor(public.retirable_amount(uid)),
    'minimum', v_min,
    'has_phone', coalesce(trim(p.phone), '') <> '',
    'account_ok', p.created_at <= now() - make_interval(hours => v_hours),
    'pending', case when v_pending.id is null then null else jsonb_build_object('id', v_pending.id, 'amount', v_pending.amount, 'created_at', v_pending.created_at) end,
    'history', coalesce((select jsonb_agg(jsonb_build_object('amount', w.amount, 'status', w.status, 'created_at', w.created_at) order by w.created_at desc)
                         from (select * from public.withdrawal_requests where user_id = uid order by created_at desc limit 10) w), '[]'::jsonb));
end;
$$;
revoke all on function public.my_withdrawal_info() from public, anon;
grant execute on function public.my_withdrawal_info() to authenticated;
