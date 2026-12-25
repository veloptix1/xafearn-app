-- =====================================================================
-- XAFEARN — REVENUS DES COMPTES MONÉTISÉS (grand livre séparé, jamais de perte pour la plateforme)
-- Bonus d'affiliation réservé aux comptes monétisés, pris sur les frais de la plateforme :
--   bonus = min(boost_pct, frais_plateforme - frais_minimum) du prix, plafonné par mois.
-- Donc la plateforme garde toujours au moins frais_minimum sur chaque vente.
-- Ne touche ni au parrainage, ni aux jetons, ni au solde, ni aux commandes existantes.
-- À lancer après 82. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

insert into public.economy_settings (key, value) values
  ('monet_revenue', '{"enabled": true, "boost_pct": 2, "floor_fee_pct": 6, "monthly_cap_fcfa": 50000}')
on conflict (key) do nothing;

create table if not exists public.monet_revenue_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  order_id    uuid not null unique,
  amount      integer not null check (amount >= 0),
  status      text not null default 'pending' check (status in ('pending', 'available', 'paid', 'cancelled')),
  created_at  timestamptz not null default now(),
  released_at timestamptz,
  paid_at     timestamptz
);
alter table public.monet_revenue_entries enable row level security;
revoke all on public.monet_revenue_entries from anon, authenticated;

create or replace function public.monet_revenue_cfg()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.economy_settings where key = 'monet_revenue'),
                  '{"enabled": true, "boost_pct": 2, "floor_fee_pct": 6, "monthly_cap_fcfa": 50000}'::jsonb);
$$;

-- À chaque vente avec affiliation : bonus réservé au compte monétisé (sans jamais bloquer la vente)
create or replace function public.monet_revenue_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare cfg jsonb; v_fee_pct integer; v_eff numeric; v_amt integer; v_month_total integer; v_cap integer;
begin
  begin
    cfg := public.monet_revenue_cfg();
    if NEW.affiliate_id is null or not coalesce((cfg ->> 'enabled')::boolean, false) then return NEW; end if;
    if not exists (select 1 from public.monet_accounts where user_id = NEW.affiliate_id and status = 'approved') then return NEW; end if;
    select fee_pct into v_fee_pct from public.market_settings where id = 1;
    v_eff := least(coalesce((cfg ->> 'boost_pct')::numeric, 0), coalesce(v_fee_pct, 0) - coalesce((cfg ->> 'floor_fee_pct')::numeric, 6));
    if v_eff <= 0 then return NEW; end if;
    v_amt := floor(NEW.price * v_eff / 100.0)::integer;
    v_cap := coalesce((cfg ->> 'monthly_cap_fcfa')::integer, 0);
    select coalesce(sum(amount), 0) into v_month_total from public.monet_revenue_entries
      where user_id = NEW.affiliate_id and status <> 'cancelled' and created_at >= date_trunc('month', now());
    v_amt := least(v_amt, greatest(v_cap - v_month_total, 0));
    if v_amt > 0 then
      insert into public.monet_revenue_entries (user_id, order_id, amount) values (NEW.affiliate_id, NEW.id, v_amt)
      on conflict (order_id) do nothing;
    end if;
  exception when others then
    null;   -- ne jamais bloquer une vente
  end;
  return NEW;
end;
$$;

drop trigger if exists monet_revenue_on_order on public.market_orders;
create trigger monet_revenue_on_order after insert on public.market_orders
  for each row execute function public.monet_revenue_on_order();

-- Passe les gains en « disponible » quand la vente est terminée, les annule si la vente est remboursée
create or replace function public.monet_revenue_sync()
returns void
language sql
security definer
set search_path = public
as $$
  update public.monet_revenue_entries e set status = 'available', released_at = now()
    from public.market_orders o where o.id = e.order_id and e.status = 'pending' and o.status = 'released';
  update public.monet_revenue_entries e set status = 'cancelled'
    from public.market_orders o where o.id = e.order_id and e.status = 'pending' and o.status = 'refunded';
$$;

-- Membre : son tableau de bord de revenus
create or replace function public.monet_revenue_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  perform public.monet_revenue_sync();
  return jsonb_build_object(
    'success', true,
    'monetized', exists (select 1 from public.monet_accounts where user_id = uid and status = 'approved'),
    'enabled', coalesce((public.monet_revenue_cfg() ->> 'enabled')::boolean, false),
    'pending', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'pending'), 0),
    'available', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'available'), 0),
    'paid', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'paid'), 0),
    'ventes', (select count(*) from public.monet_revenue_entries where user_id = uid and status <> 'cancelled'),
    'mois_plafond', coalesce((public.monet_revenue_cfg() ->> 'monthly_cap_fcfa')::integer, 0),
    'mois_utilise', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status <> 'cancelled' and created_at >= date_trunc('month', now())), 0)
  );
end;
$$;

-- Admin : réglages (bornes de sécurité incluses)
create or replace function public.admin_monet_revenue_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_boost numeric := coalesce((p ->> 'boost_pct')::numeric, 2); v_floor numeric := coalesce((p ->> 'floor_fee_pct')::numeric, 6);
        v_cap integer := coalesce((p ->> 'monthly_cap_fcfa')::integer, 0);
begin
  perform public.control_assert_admin();
  if v_boost < 0 or v_boost > 10 then return jsonb_build_object('success', false, 'error', 'Bonus entre 0 et 10 %.'); end if;
  if v_floor < 0 or v_floor > 30 then return jsonb_build_object('success', false, 'error', 'Frais minimum entre 0 et 30 %.'); end if;
  if v_cap < 0 then return jsonb_build_object('success', false, 'error', 'Plafond invalide.'); end if;
  insert into public.economy_settings (key, value) values ('monet_revenue', jsonb_build_object(
    'enabled', coalesce((p ->> 'enabled')::boolean, false), 'boost_pct', v_boost, 'floor_fee_pct', v_floor, 'monthly_cap_fcfa', v_cap))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public.control_log('monetisation_revenus_config', null, p);
  return jsonb_build_object('success', true);
end;
$$;

-- Admin : aperçu des montants à payer
create or replace function public.admin_monet_revenue_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  perform public.monet_revenue_sync();
  return jsonb_build_object(
    'config', public.monet_revenue_cfg(),
    'pending', coalesce((select sum(amount) from public.monet_revenue_entries where status = 'pending'), 0),
    'available', coalesce((select sum(amount) from public.monet_revenue_entries where status = 'available'), 0),
    'paid', coalesce((select sum(amount) from public.monet_revenue_entries where status = 'paid'), 0),
    'a_payer', coalesce((
      select jsonb_agg(x order by (x ->> 'montant')::int desc) from (
        select jsonb_build_object('user_id', e.user_id, 'nom', coalesce(nullif(p.full_name, ''), 'Membre'),
                                  'telephone', p.phone, 'montant', sum(e.amount)) as x
        from public.monet_revenue_entries e left join public.profiles p on p.id = e.user_id
        where e.status = 'available'
        group by e.user_id, p.full_name, p.phone
      ) s), '[]'::jsonb));
end;
$$;

-- Admin : marquer payé (après envoi manuel du paiement). Rien n'est envoyé automatiquement.
create or replace function public.admin_monet_revenue_pay(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_total integer;
begin
  perform public.control_assert_admin();
  perform public.monet_revenue_sync();
  select coalesce(sum(amount), 0) into v_total from public.monet_revenue_entries where user_id = p_user and status = 'available';
  if v_total <= 0 then return jsonb_build_object('success', false, 'error', 'Aucun montant disponible.'); end if;
  update public.monet_revenue_entries set status = 'paid', paid_at = now() where user_id = p_user and status = 'available';
  perform public.control_log('monetisation_revenus_paye', array[p_user], jsonb_build_object('montant', v_total));
  return jsonb_build_object('success', true, 'montant', v_total);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['monet_revenue_cfg()', 'monet_revenue_sync()', 'monet_revenue_me()', 'admin_monet_revenue_save(jsonb)', 'admin_monet_revenue_overview()', 'admin_monet_revenue_pay(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.monet_revenue_on_order() from public, anon, authenticated;
end $$;
