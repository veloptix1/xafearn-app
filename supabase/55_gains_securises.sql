-- =====================================================================
-- XAFEARN — GAINS SÉCURISÉS : récupération manuelle des paliers, parrain verrouillé, argent en attente
-- À lancer après 54. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- 1) Le parrain ne peut plus être changé par un membre (seul le système à l'inscription le fixe)
create or replace function public.profiles_referrer_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and new.referred_by is distinct from old.referred_by and not public.is_admin() then
    raise exception 'Le parrain ne peut pas être modifié.';
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_referrer_lock() from public, anon, authenticated;
drop trigger if exists profiles_referrer_lock on public.profiles;
create trigger profiles_referrer_lock before update of referred_by on public.profiles
  for each row execute function public.profiles_referrer_lock();

-- 2) Plus de versement automatique des paliers : le membre les récupère lui-même
drop trigger if exists gold_on_activation on public.profiles;

-- 3) Montant « en attente » par filleul direct qui n'a pas encore activé (réglage, à confirmer)
insert into public.app_settings (key, value) values ('referral_pending_fcfa', '800')
on conflict (key) do nothing;

-- 4) Résumé du parrain : en attente, retirable, filleuls
create or replace function public.referral_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_amt numeric; v_bal numeric; v_wait integer; v_prem integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select coalesce((select value::numeric from public.app_settings where key = 'referral_pending_fcfa'), 800) into v_amt;
  select coalesce(balance, 0) into v_bal from public.profiles where id = uid;
  select count(*) filter (where is_premium is not true), count(*) filter (where is_premium is true)
    into v_wait, v_prem from public.profiles where referred_by = uid;
  return jsonb_build_object('success', true,
    'pending_fcfa', v_wait * v_amt,
    'pending_count', v_wait,
    'premium_count', v_prem,
    'withdrawable_fcfa', v_bal,
    'per_referral', v_amt,
    'filleuls', coalesce((select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(p.full_name, ''), 'Membre'),
        'premium', coalesce(p.is_premium, false),
        'joined', p.created_at) order by p.created_at desc)
      from public.profiles p where p.referred_by = uid), '[]'::jsonb));
end;
$$;

-- 5) Récupération d'un palier : vérifié et verrouillé côté serveur
create or replace function public.gold_claim(p_tier integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); t record; v_count integer; v_bal numeric;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  -- verrou sur le membre : deux clics simultanés ne peuvent pas payer deux fois
  perform 1 from public.profiles where id = uid for update;

  select * into t from public.gold_tiers where num = p_tier;
  if not found then return jsonb_build_object('success', false, 'error', 'Palier inconnu.'); end if;

  v_count := public.gold_direct_count(uid);
  if v_count < t.threshold then
    return jsonb_build_object('success', false, 'error', 'Palier non atteint : il te manque ' || (t.threshold - v_count) || ' filleul(s) direct(s) Premium.'); end if;

  if exists (select 1 from public.gold_payouts where user_id = uid and tier_num = t.num) then
    return jsonb_build_object('success', false, 'error', 'Ce palier a déjà été récupéré.'); end if;

  -- verrou global sur le fonds : évite qu'on promette plus que ce qui est réellement là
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

-- 6) Statut des paliers : ajoute « récupérable »
create or replace function public.gold_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_count integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  v_count := public.gold_direct_count(uid);
  return jsonb_build_object('success', true, 'count', v_count,
    'total_paid', coalesce((select sum(amount) from public.gold_payouts where user_id = uid), 0),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object(
        'num', t.num, 'name', t.name, 'threshold', t.threshold, 'reward', t.reward, 'tagline', t.tagline,
        'reached', v_count >= t.threshold,
        'paid', exists (select 1 from public.gold_payouts p where p.user_id = uid and p.tier_num = t.num),
        'claimable', v_count >= t.threshold and not exists (select 1 from public.gold_payouts p where p.user_id = uid and p.tier_num = t.num))
      order by t.num) from public.gold_tiers t), '[]'::jsonb));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['referral_summary()', 'gold_claim(integer)', 'gold_status()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
