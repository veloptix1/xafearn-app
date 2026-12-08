-- =====================================================================
-- XAFEARN — PALIERS GOLD (automatiques, filleuls directs uniquement)
-- Le gain d'un palier est versé une seule fois, automatiquement, dès que le nombre de filleuls directs
-- Premium atteint le seuil. Il n'est versé que si le fonds de récompenses le couvre (sinon il attend).
-- À lancer après 53. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create table if not exists public.gold_tiers (
  num       integer primary key,
  name      text not null,
  threshold integer not null check (threshold > 0),      -- filleuls directs Premium requis
  reward    numeric not null check (reward > 0),         -- gain versé à l'atteinte, en FCFA
  tagline   text not null default ''
);
alter table public.gold_tiers enable row level security;
revoke all on public.gold_tiers from anon, authenticated;

insert into public.gold_tiers (num, name, threshold, reward, tagline) values
  (1, 'Bronze',   5,     1250,    'Tes 5 premiers filleuls directs'),
  (2, 'Argent',   20,    5000,    'Une équipe qui grandit'),
  (3, 'Or',       100,   25000,   'Cent membres dans ton cercle'),
  (4, 'Platine',  300,   75000,   'Un réseau solide'),
  (5, 'Diamant',  600,   150000,  'Six cents filleuls directs'),
  (6, 'Émeraude', 2000,  500000,  'Deux mille membres activés'),
  (7, 'Rubis',    8000,  2000000, 'Huit mille membres activés'),
  (8, 'Légende',  15000, 3750000, 'Le sommet du réseau')
on conflict (num) do nothing;

create table if not exists public.gold_payouts (
  user_id   uuid not null,
  tier_num  integer not null references public.gold_tiers(num),
  amount    numeric not null,
  paid_at   timestamptz not null default now(),
  primary key (user_id, tier_num)
);
alter table public.gold_payouts enable row level security;
drop policy if exists "gold_payouts_own" on public.gold_payouts;
create policy "gold_payouts_own" on public.gold_payouts for select to authenticated using (user_id = auth.uid());

-- Nombre de filleuls directs devenus Premium
create or replace function public.gold_direct_count(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.profiles where referred_by = p_user and is_premium = true;
$$;

-- Vérifie les paliers et verse ceux qui sont atteints et financés
create or replace function public.gold_check(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer; t record; v_paid integer := 0;
begin
  v_count := public.gold_direct_count(p_user);
  for t in select * from public.gold_tiers where threshold <= v_count order by num loop
    continue when exists (select 1 from public.gold_payouts where user_id = p_user and tier_num = t.num);
    -- Le fonds doit couvrir le palier, sinon il attend la prochaine activation
    continue when public.reward_pool_balance() < t.reward;
    insert into public.gold_payouts (user_id, tier_num, amount) values (p_user, t.num, t.reward);
    update public.profiles set balance = coalesce(balance, 0) + t.reward where id = p_user;
    insert into public.reward_pool (direction, amount_fcfa, source, user_id) values ('out', t.reward, 'palier_gold', p_user);
    insert into public.transactions (user_id, amount, type, description) values (p_user, t.reward, 'palier_gold', 'Palier ' || t.name || ' atteint');
    insert into public.notifications (user_id, title, message, link)
    values (p_user, 'Palier ' || t.name || ' atteint', 'Tu as gagné ' || t.reward || ' FCFA. Bravo !', '/dashboard/bonus');
    v_paid := v_paid + 1;
  end loop;
  return v_paid;
end;
$$;

-- Déclenchement : à chaque activation Premium d'un filleul direct
create or replace function public.gold_on_activation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.is_premium is true and coalesce(OLD.is_premium, false) is false and NEW.referred_by is not null then
    perform public.gold_check(NEW.referred_by);
  end if;
  return NEW;
end;
$$;
revoke all on function public.gold_on_activation() from public, anon, authenticated;
drop trigger if exists gold_on_activation on public.profiles;
create trigger gold_on_activation after update of is_premium on public.profiles
  for each row execute function public.gold_on_activation();

-- Lecture pour le membre : sa progression, ses paliers et ce qu'il a déjà reçu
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
        'paid', exists (select 1 from public.gold_payouts p where p.user_id = uid and p.tier_num = t.num))
      order by t.num) from public.gold_tiers t), '[]'::jsonb));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['gold_direct_count(uuid)', 'gold_check(uuid)', 'gold_status()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
