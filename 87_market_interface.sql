-- =====================================================================
-- XAFEARN — MARKET : SUIVI DES LIENS, VITRINE, STATISTIQUES AFFILIÉ
-- Lien suivi : /dashboard/marche/annonce?ref=CODE (CODE = ton code de parrainage).
-- Attribution : le dernier clic de l'acheteur sur cette annonce, dans les 30 jours.
-- Refus : auto-affiliation, affilié = vendeur, même numéro de téléphone.
-- Ne modifie ni buy_listing, ni le parrainage, ni le solde.
-- À lancer après 86. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create table if not exists public.market_clicks (
  id           uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null,
  listing_id   uuid not null,
  visitor_id   uuid,
  created_at   timestamptz not null default now()
);
create index if not exists market_clicks_visitor on public.market_clicks (visitor_id, listing_id, created_at desc);
create table if not exists public.market_featured (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.market_listings(id) on delete cascade,
  message    text not null default '',
  position   integer not null default 0,
  active     boolean not null default true,
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz,
  created_at timestamptz not null default now()
);
alter table public.market_clicks enable row level security;
alter table public.market_featured enable row level security;
revoke all on public.market_clicks, public.market_featured from anon, authenticated;

-- Enregistre un clic sur un lien suivi (jamais sur son propre lien)
create or replace function public.market_track_click(p_code text, p_listing uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare owner uuid;
begin
  if auth.uid() is null then return jsonb_build_object('success', false); end if;
  select id into owner from public.profiles where referral_code = upper(trim(coalesce(p_code, '')));
  if owner is null or owner = auth.uid() then return jsonb_build_object('success', false); end if;
  if not exists (select 1 from public.market_listings where id = p_listing) then return jsonb_build_object('success', false); end if;
  insert into public.market_clicks (affiliate_id, listing_id, visitor_id) values (owner, p_listing, auth.uid());
  return jsonb_build_object('success', true);
end;
$$;

-- Affilié à retenir pour un achat : dernier clic de l'acheteur dans les 30 jours, avec les garde-fous
create or replace function public.market_attribution(p_listing uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_seller uuid; v_buyer_phone text; c record; v_aff_phone text;
begin
  if uid is null then return null; end if;
  select seller_id into v_seller from public.market_listings where id = p_listing;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into v_buyer_phone from public.profiles where id = uid;
  for c in
    select cl.affiliate_id from public.market_clicks cl
    where cl.listing_id = p_listing and cl.visitor_id = uid and cl.created_at > now() - interval '30 days'
    order by cl.created_at desc
  loop
    if c.affiliate_id = uid or c.affiliate_id = v_seller then continue; end if;
    select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into v_aff_phone from public.profiles where id = c.affiliate_id;
    if length(coalesce(v_aff_phone, '')) >= 8 and v_aff_phone = coalesce(v_buyer_phone, '') then continue; end if;
    return c.affiliate_id;
  end loop;
  return null;
end;
$$;

-- Accueil du Market : catégories, vitrine, nouveautés, plus vendues, activité du mois
create or replace function public.market_home()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'nombre', n) order by n desc)
                            from (select kind, count(*) n from public.market_listings where status = 'open' group by kind) s), '[]'::jsonb),
    'vitrine', coalesce((select jsonb_agg(x order by x ->> 'position') from (
        select jsonb_build_object('id', l.id, 'titre', l.title, 'prix', l.price_fcfa, 'message', f.message, 'position', f.position) as x
        from public.market_featured f join public.market_listings l on l.id = f.listing_id
        where f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and l.status = 'open') s), '[]'::jsonb),
    'nouveautes', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'titre', title, 'prix', price_fcfa, 'categorie', kind) as x
        from public.market_listings where status = 'open' order by created_at desc limit 10) s), '[]'::jsonb),
    'plus_vendues', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'titre', title, 'prix', price_fcfa, 'categorie', kind, 'ventes', sales_count) as x
        from public.market_listings where status = 'open' and sales_count > 0 order by sales_count desc limit 10) s), '[]'::jsonb),
    'ventes_du_mois', (select count(*) from public.market_orders where created_at >= date_trunc('month', now()))
  );
end;
$$;

-- Studio : mes clics, mes ventes, mes gains d'affiliation
create or replace function public.market_affiliate_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_clicks integer; v_sales integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select count(*) into v_clicks from public.market_clicks where affiliate_id = uid;
  select count(*) into v_sales from public.market_orders where affiliate_id = uid and status <> 'refunded';
  return jsonb_build_object(
    'success', true,
    'code', coalesce((select referral_code from public.profiles where id = uid), ''),
    'clics', v_clicks,
    'clics_30j', (select count(*) from public.market_clicks where affiliate_id = uid and created_at > now() - interval '30 days'),
    'ventes', v_sales,
    'taux', case when v_clicks > 0 then round(v_sales * 100.0 / v_clicks, 1) else 0 end,
    'gains', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'released'), 0),
    'en_attente', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'held'), 0),
    'par_annonce', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('titre', l.title, 'clics', count(c.id)) as x
        from public.market_clicks c join public.market_listings l on l.id = c.listing_id
        where c.affiliate_id = uid group by l.title order by count(c.id) desc limit 5) s), '[]'::jsonb));
end;
$$;

-- Admin : vitrine
create or replace function public.admin_market_featured_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(x order by x ->> 'position') from (
    select jsonb_build_object('id', f.id, 'listing_id', f.listing_id, 'titre', l.title, 'message', f.message,
      'position', f.position, 'active', f.active, 'ends_at', f.ends_at) as x
    from public.market_featured f left join public.market_listings l on l.id = f.listing_id) s), '[]'::jsonb);
end;
$$;

create or replace function public.admin_market_featured_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  perform public.control_assert_admin();
  if nullif(p ->> 'listing_id', '') is null then return jsonb_build_object('success', false, 'error', 'Choisis une annonce.'); end if;
  if nullif(p ->> 'id', '') is null then
    insert into public.market_featured (listing_id, message, position, active, ends_at)
    values ((p ->> 'listing_id')::uuid, coalesce(p ->> 'message', ''), coalesce((p ->> 'position')::integer, 0),
            coalesce((p ->> 'active')::boolean, true), nullif(p ->> 'ends_at', '')::timestamptz) returning id into v_id;
  else
    update public.market_featured set listing_id = (p ->> 'listing_id')::uuid, message = coalesce(p ->> 'message', ''),
      position = coalesce((p ->> 'position')::integer, position), active = coalesce((p ->> 'active')::boolean, active),
      ends_at = nullif(p ->> 'ends_at', '')::timestamptz where id = (p ->> 'id')::uuid returning id into v_id;
  end if;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

create or replace function public.admin_market_featured_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  delete from public.market_featured where id = p_id;
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['market_track_click(text,uuid)', 'market_attribution(uuid)', 'market_home()', 'market_affiliate_stats()',
    'admin_market_featured_list()', 'admin_market_featured_save(jsonb)', 'admin_market_featured_delete(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
