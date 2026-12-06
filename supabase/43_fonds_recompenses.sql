-- =====================================================================
-- XAFEARN — FONDS DE RÉCOMPENSES : chaque gain est adossé à de l'argent entré
-- 1) Les activations Premium alimentent le fonds (prix - commissions versées).
-- 2) Le bonus d'inscription n'est versé qu'après l'activation Premium du filleul, et si le fonds le couvre.
-- 3) Le bonus quotidien (Premium) est payé depuis le fonds, sinon il est refusé.
-- 4) Un compte déjà Premium ne peut plus payer l'activation une seconde fois.
-- Commissions 50/25/10 inchangées. Tout se règle depuis l'admin.
-- À lancer APRÈS 33 et 40. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- 1) Journal du fonds (entrées et sorties)
create table if not exists public.reward_pool (
  id          bigint generated always as identity primary key,
  direction   text not null check (direction in ('in', 'out')),
  amount_fcfa numeric not null check (amount_fcfa > 0),
  source      text not null,
  user_id     uuid,
  created_at  timestamptz not null default now()
);
alter table public.reward_pool enable row level security;
drop policy if exists "reward_pool_admin" on public.reward_pool;
create policy "reward_pool_admin" on public.reward_pool for select to authenticated using (public.is_admin());

create or replace function public.reward_pool_balance()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when direction = 'in' then amount_fcfa else -amount_fcfa end), 0) from public.reward_pool;
$$;
revoke all on function public.reward_pool_balance() from public, anon, authenticated;

-- 2) Réglages des bonus (admin)
insert into public.economy_settings (key, value) values
  ('bonus_inscription', '{"enabled": true, "amount_fcfa": 50, "require_referee_premium": true, "require_referee_phone": true}'),
  ('bonus_daily', '{"enabled": true, "coins": 50}')
on conflict (key) do nothing;

-- 3) Inscription : la récompense est créée EN ATTENTE de conditions (plus aucun gain immédiat)
create or replace function public.handle_new_referral_bonus()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_cfg jsonb; v_reward numeric; v_joined timestamptz := coalesce((to_jsonb(NEW) ->> 'created_at')::timestamptz, now());
begin
  if NEW.referred_by is null or NEW.referred_by = NEW.id then return NEW; end if;
  if TG_OP = 'UPDATE' then
    if OLD.referred_by is not distinct from NEW.referred_by then return NEW; end if;
    if OLD.referred_by is not null then return NEW; end if;
    if v_joined < now() - interval '10 minutes' then return NEW; end if;
  end if;
  v_cfg := public.econ_get('bonus_inscription');
  if coalesce((v_cfg ->> 'enabled')::boolean, true) is false then return NEW; end if;
  v_reward := coalesce((v_cfg ->> 'amount_fcfa')::numeric, 50);
  if not exists (select 1 from public.bonus_earnings where referred_id = NEW.id) then
    insert into public.bonus_earnings (referrer_id, referred_id, amount, status, available_at)
    values (NEW.referred_by, NEW.id, v_reward, 'awaiting_conditions', now());
  end if;
  return NEW;
end;
$$;

-- 4) Libération : conditions remplies ET fonds suffisant ET argent entré (activation du filleul)
create or replace function public.bonus_release_for_referee(p_referee uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_cfg jsonb; v_prof record; v_hold integer; r record; v_done integer := 0;
begin
  v_cfg := public.econ_get('bonus_inscription');
  select is_premium, phone into v_prof from public.profiles where id = p_referee;
  if coalesce((v_cfg ->> 'require_referee_premium')::boolean, true) and not coalesce(v_prof.is_premium, false) then return 0; end if;
  if coalesce((v_cfg ->> 'require_referee_phone')::boolean, true) and coalesce(v_prof.phone, '') = '' then return 0; end if;

  select nullif(value, '')::int into v_hold from public.app_settings where key = 'bonus_hold_days';
  v_hold := greatest(coalesce(v_hold, 0), 0);

  for r in select * from public.bonus_earnings where referred_id = p_referee and status = 'awaiting_conditions' for update loop
    if public.reward_pool_balance() < r.amount then continue; end if;
    insert into public.reward_pool (direction, amount_fcfa, source, user_id) values ('out', r.amount, 'bonus_inscription', r.referrer_id);
    update public.bonus_earnings
       set status = case when v_hold = 0 then 'available' else 'pending' end,
           available_at = now() + make_interval(days => v_hold)
     where id = r.id;
    insert into public.notifications (user_id, title, message, link)
    values (r.referrer_id, '🎉 Bonus parrainage', 'Tu as gagné ' || r.amount || ' FCFA : ton filleul a activé son compte.', '/dashboard/bonus');
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
revoke all on function public.bonus_release_for_referee(uuid) from public, anon, authenticated;

-- 5) Activation Premium : même calcul de commissions (50/25/10), refus si déjà Premium,
--    le reste alimente le fonds, puis libération des bonus d'inscription du filleul
create or replace function public.activate_premium_account_inner(p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_price numeric; v_balance numeric; v_referrer_id uuid; v_grand_referrer_id uuid; v_great_grand_referrer_id uuid;
  v_amount_to_credit numeric; v_already boolean; v_distribue numeric := 0;
begin
  select coalesce(is_premium, false) into v_already from public.profiles where id = p_user_id;
  if v_already then
    return jsonb_build_object('success', false, 'error', 'Ton compte est déjà Premium.'); end if;

  select value::numeric into v_price from public.app_settings where key = 'activation_price';
  select balance, referred_by into v_balance, v_referrer_id from public.profiles where id = p_user_id;
  if v_balance < v_price then
    return jsonb_build_object('success', false, 'error', 'Solde insuffisant. Il faut ' || v_price || ' FCFA.'); end if;

  update public.profiles set balance = balance - v_price, is_premium = true, premium_activated_at = now() where id = p_user_id;

  if v_referrer_id is not null and exists (select 1 from public.profiles where id = v_referrer_id and is_premium = true) then
    v_amount_to_credit := v_price * 0.50;
    update public.profiles set balance = balance + v_amount_to_credit where id = v_referrer_id;
    insert into public.transactions (user_id, amount, type, description) values (v_referrer_id, v_amount_to_credit, 'referral_l1', 'Commission Niveau 1 (50%)');
    v_distribue := v_distribue + v_amount_to_credit;

    select referred_by into v_grand_referrer_id from public.profiles where id = v_referrer_id;
    if v_grand_referrer_id is not null and exists (select 1 from public.profiles where id = v_grand_referrer_id and is_premium = true) then
      v_amount_to_credit := v_price * 0.25;
      update public.profiles set balance = balance + v_amount_to_credit where id = v_grand_referrer_id;
      insert into public.transactions (user_id, amount, type, description) values (v_grand_referrer_id, v_amount_to_credit, 'referral_l2', 'Commission Niveau 2 (25%)');
      v_distribue := v_distribue + v_amount_to_credit;

      select referred_by into v_great_grand_referrer_id from public.profiles where id = v_grand_referrer_id;
      if v_great_grand_referrer_id is not null and exists (select 1 from public.profiles where id = v_great_grand_referrer_id and is_premium = true) then
        v_amount_to_credit := v_price * 0.10;
        update public.profiles set balance = balance + v_amount_to_credit where id = v_great_grand_referrer_id;
        insert into public.transactions (user_id, amount, type, description) values (v_great_grand_referrer_id, v_amount_to_credit, 'referral_l3', 'Commission Niveau 3 (10%)');
        v_distribue := v_distribue + v_amount_to_credit;
      end if;
    end if;
  end if;

  -- L'argent qui reste entre dans le fonds de récompenses
  insert into public.reward_pool (direction, amount_fcfa, source, user_id)
  values ('in', v_price - v_distribue, 'activation_premium', p_user_id);

  -- Le filleul vient d'activer : ses bonus d'inscription peuvent être libérés si le fonds les couvre
  perform public.bonus_release_for_referee(p_user_id);

  return jsonb_build_object('success', true, 'message', 'Compte activé et commissions distribuées.');
end;
$$;

-- 6) Bonus quotidien : Premium, une fois par jour, payé depuis le fonds
create or replace function public.claim_daily_bonus()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); p record; v_cfg jsonb; v_coins integer; v_value numeric; v_rate numeric; today date := (now() at time zone 'utc')::date;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  v_cfg := public.econ_get('bonus_daily');
  if coalesce((v_cfg ->> 'enabled')::boolean, true) is false then
    return jsonb_build_object('success', false, 'error', 'Le bonus quotidien est suspendu pour le moment.'); end if;
  v_coins := coalesce((v_cfg ->> 'coins')::int, 50);

  select id, is_premium, coins_balance into p from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;
  if not coalesce(p.is_premium, false) then return jsonb_build_object('success', false, 'error', 'Bonus réservé aux comptes Premium.'); end if;
  if exists (select 1 from public.daily_bonus_claims where user_id = uid and claim_date = today) then
    return jsonb_build_object('success', false, 'error', 'Bonus déjà réclamé aujourd''hui.'); end if;

  v_rate := coalesce((public.get_coin_rates() ->> 'fcfa_per_coin')::numeric, 0.3);
  v_value := v_coins * v_rate;
  if public.reward_pool_balance() < v_value then
    return jsonb_build_object('success', false, 'error', 'Bonus indisponible pour le moment. Reviens plus tard.'); end if;

  insert into public.daily_bonus_claims (user_id, claim_date) values (uid, today);
  update public.profiles set coins_balance = coalesce(coins_balance, 0) + v_coins where id = uid;
  insert into public.reward_pool (direction, amount_fcfa, source, user_id) values ('out', v_value, 'bonus_quotidien', uid);
  return jsonb_build_object('success', true, 'coins', v_coins, 'new_balance', coalesce(p.coins_balance, 0) + v_coins);
end;
$$;

-- 7) Admin : réglages et tableau du fonds
create or replace function public.admin_bonus_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare k text;
begin
  perform public.control_assert_admin();
  foreach k in array array['bonus_inscription', 'bonus_daily'] loop
    if p ? k then
      insert into public.economy_settings (key, value) values (k, p -> k)
      on conflict (key) do update set value = public.economy_settings.value || (p -> k), updated_at = now();
    end if;
  end loop;
  perform public.control_log('bonus_reglages', null, p);
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

create or replace function public.admin_pool_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return jsonb_build_object(
    'solde', public.reward_pool_balance(),
    'entrees', coalesce((select sum(amount_fcfa) from public.reward_pool where direction = 'in'), 0),
    'sorties', coalesce((select sum(amount_fcfa) from public.reward_pool where direction = 'out'), 0),
    'en_attente', coalesce((select count(*) from public.bonus_earnings where status = 'awaiting_conditions'), 0),
    'mouvements', coalesce((select jsonb_agg(x) from (select direction, amount_fcfa, source, created_at from public.reward_pool order by created_at desc limit 20) x), '[]'::jsonb));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_bonus_save(jsonb)', 'admin_pool_overview()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['claim_daily_bonus()', 'activate_premium_account_inner(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
  grant execute on function public.claim_daily_bonus() to authenticated;
end $$;
