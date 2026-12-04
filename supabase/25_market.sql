-- =====================================================================
-- XAFEARN — MARKET : vente de sites, applications, chaînes et groupes Telegram / WhatsApp
-- Supabase > SQL Editor > coller TOUT > Run. À lancer après 10 (contrôle admin) et 23.
-- Règles : publier = Premium (vérifié ici, pas dans l'app). Coordonnées du vendeur visibles seulement
-- après achat. Paiement bloqué (séquestre) jusqu'à confirmation ou délai. Affiliation plafonnée.
-- =====================================================================

-- 1) Réglages (une seule ligne)
create table if not exists public.market_settings (
  id              int primary key default 1 check (id = 1),
  enabled         boolean not null default true,
  premium_required boolean not null default true,
  fee_pct         int not null default 10 check (fee_pct between 0 and 50),
  affiliate_max_pct int not null default 30 check (affiliate_max_pct between 0 and 50),
  escrow_hours    int not null default 72 check (escrow_hours between 1 and 720),
  max_active_listings int not null default 30 check (max_active_listings between 1 and 500),
  updated_at      timestamptz not null default now()
);
insert into public.market_settings (id) values (1) on conflict (id) do nothing;
alter table public.market_settings enable row level security;

-- 2) Annonces
create table if not exists public.market_listings (
  id           uuid primary key default gen_random_uuid(),
  seller_id    uuid not null,
  kind         text not null check (kind in ('website','app','telegram_channel','telegram_group','whatsapp_channel','whatsapp_group','other')),
  title        text not null check (char_length(title) between 3 and 80),
  description  text not null default '' check (char_length(description) <= 3000),
  included     text not null default '' check (char_length(included) <= 1000),
  price_fcfa   integer not null default 0 check (price_fcfa between 0 and 50000000),
  audience_count integer not null default 0 check (audience_count >= 0),
  demo_url     text check (demo_url is null or demo_url ~* '^https://'),
  images       text[] not null default '{}' check (cardinality(images) <= 6),
  tags         text[] not null default '{}' check (cardinality(tags) <= 8),
  affiliate_pct int not null default 0 check (affiliate_pct between 0 and 50),
  status       text not null default 'draft' check (status in ('draft','pending','approved','rejected','archived')),
  reject_reason text,
  sales_count  integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists market_listings_status_idx on public.market_listings (status, created_at desc);
create index if not exists market_listings_seller_idx on public.market_listings (seller_id);
alter table public.market_listings enable row level security;
drop policy if exists "market_select_public" on public.market_listings;
create policy "market_select_public" on public.market_listings for select to authenticated
  using (status = 'approved' or seller_id = auth.uid() or public.is_admin());

-- 3) Coordonnées : jamais lisibles directement, seulement via get_market_listing après achat
create table if not exists public.market_listing_secrets (
  listing_id       uuid primary key references public.market_listings(id) on delete cascade,
  contact_whatsapp text,
  contact_telegram text,
  transfer_info    text check (transfer_info is null or char_length(transfer_info) <= 500)
);
alter table public.market_listing_secrets enable row level security;

-- 4) Commandes (séquestre)
create table if not exists public.market_orders (
  id             uuid primary key default gen_random_uuid(),
  listing_id     uuid not null references public.market_listings(id),
  buyer_id       uuid not null,
  seller_id      uuid not null,
  affiliate_id   uuid,
  price          integer not null,
  fee            integer not null,
  affiliate_amount integer not null default 0,
  seller_amount  integer not null,
  status         text not null default 'held' check (status in ('held','released','refunded','disputed')),
  held_until     timestamptz not null,
  dispute_reason text,
  created_at     timestamptz not null default now(),
  released_at    timestamptz
);
create unique index if not exists market_one_open_order on public.market_orders (listing_id, buyer_id) where status in ('held','disputed');
create index if not exists market_orders_buyer_idx on public.market_orders (buyer_id, created_at desc);
create index if not exists market_orders_seller_idx on public.market_orders (seller_id, created_at desc);
alter table public.market_orders enable row level security;
drop policy if exists "market_orders_parties" on public.market_orders;
create policy "market_orders_parties" on public.market_orders for select to authenticated
  using (buyer_id = auth.uid() or seller_id = auth.uid() or affiliate_id = auth.uid() or public.is_admin());

-- Aucune écriture directe : tout passe par les fonctions ci-dessous
revoke insert, update, delete on public.market_listings from authenticated, anon;
revoke insert, update, delete on public.market_orders from authenticated, anon;

-- ─────────────────────────────────────────────────────────────────────
-- Fonctions utilitaires
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.market_notify_admins(p_title text, p_msg text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, message, link)
  select p.id, p_title, p_msg, p_link from public.profiles p where p.role = 'admin' or coalesce((to_jsonb(p) ->> 'is_admin')::boolean, false);
$$;
revoke all on function public.market_notify_admins(text, text, text) from public, anon, authenticated;

-- Enregistrer un brouillon (aucune vérification Premium ici : on peut tout préparer)
create or replace function public.market_save_draft(
  p_id uuid, p_kind text, p_title text, p_description text, p_price integer, p_audience integer,
  p_included text, p_demo_url text, p_images text[], p_tags text[], p_affiliate_pct integer,
  p_contact_whatsapp text, p_contact_telegram text, p_transfer_info text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cfg record; l record; v_id uuid; v_status text; img text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.market_settings where id = 1;
  if not cfg.enabled then return jsonb_build_object('success', false, 'error', 'Le Market est fermé pour le moment.'); end if;

  if p_kind not in ('website','app','telegram_channel','telegram_group','whatsapp_channel','whatsapp_group','other') then
    return jsonb_build_object('success', false, 'error', 'Type de produit invalide.'); end if;
  if length(trim(coalesce(p_title, ''))) < 3 or length(p_title) > 80 then
    return jsonb_build_object('success', false, 'error', 'Titre : 3 à 80 caractères.'); end if;
  if coalesce(p_price, -1) < 0 or p_price > 50000000 then
    return jsonb_build_object('success', false, 'error', 'Prix invalide.'); end if;
  if coalesce(p_audience, 0) < 0 then
    return jsonb_build_object('success', false, 'error', 'Nombre d''abonnés invalide.'); end if;
  if coalesce(p_affiliate_pct, 0) < 0 or coalesce(p_affiliate_pct, 0) > cfg.affiliate_max_pct then
    return jsonb_build_object('success', false, 'error', 'Affiliation : de 0 à ' || cfg.affiliate_max_pct || '%.'); end if;
  if coalesce(p_demo_url, '') <> '' and p_demo_url !~* '^https://[^\s]+$' then
    return jsonb_build_object('success', false, 'error', 'Le lien de démo doit commencer par https://'); end if;
  if coalesce(array_length(p_images, 1), 0) > 6 then
    return jsonb_build_object('success', false, 'error', '6 photos maximum.'); end if;
  foreach img in array coalesce(p_images, '{}') loop
    if img !~* '^https://[^\s]+$' then return jsonb_build_object('success', false, 'error', 'Photo invalide.'); end if;
  end loop;
  if length(coalesce(p_description, '')) > 3000 or length(coalesce(p_included, '')) > 1000 then
    return jsonb_build_object('success', false, 'error', 'Description ou contenu inclus trop longs.'); end if;

  if p_id is null then
    if (select count(*) from public.market_listings where seller_id = uid and status in ('draft','pending','approved')) >= cfg.max_active_listings then
      return jsonb_build_object('success', false, 'error', 'Tu as atteint la limite d''annonces actives.'); end if;
    insert into public.market_listings (seller_id, kind, title, description, included, price_fcfa, audience_count, demo_url, images, tags, affiliate_pct, status)
    values (uid, p_kind, trim(p_title), coalesce(p_description, ''), coalesce(p_included, ''), p_price, coalesce(p_audience, 0),
            nullif(trim(coalesce(p_demo_url, '')), ''), coalesce(p_images, '{}'), coalesce(p_tags, '{}'), coalesce(p_affiliate_pct, 0), 'draft')
    returning id into v_id;
  else
    select * into l from public.market_listings where id = p_id and seller_id = uid;
    if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
    -- une annonce déjà publiée repasse en vérification après modification
    v_status := case when l.status = 'approved' then 'pending' else 'draft' end;
    update public.market_listings set kind = p_kind, title = trim(p_title), description = coalesce(p_description, ''),
      included = coalesce(p_included, ''), price_fcfa = p_price, audience_count = coalesce(p_audience, 0),
      demo_url = nullif(trim(coalesce(p_demo_url, '')), ''), images = coalesce(p_images, '{}'), tags = coalesce(p_tags, '{}'),
      affiliate_pct = coalesce(p_affiliate_pct, 0), status = v_status, reject_reason = null, updated_at = now()
    where id = p_id returning id into v_id;
  end if;

  insert into public.market_listing_secrets (listing_id, contact_whatsapp, contact_telegram, transfer_info)
  values (v_id, nullif(trim(coalesce(p_contact_whatsapp, '')), ''), nullif(trim(coalesce(p_contact_telegram, '')), ''), nullif(trim(coalesce(p_transfer_info, '')), ''))
  on conflict (listing_id) do update set contact_whatsapp = excluded.contact_whatsapp, contact_telegram = excluded.contact_telegram, transfer_info = excluded.transfer_info;

  return jsonb_build_object('success', true, 'id', v_id, 'status', coalesce(v_status, 'draft'));
end;
$$;

-- Publier : c'est ICI que le Premium est vérifié
create or replace function public.market_submit(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cfg record; me record; l record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.market_settings where id = 1;
  select id, role, is_admin, is_premium into me from public.profiles where id = uid;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;

  if cfg.premium_required and not (coalesce(me.is_premium, false) or me.role = 'admin' or coalesce(me.is_admin, false)) then
    return jsonb_build_object('success', false, 'code', 'premium_required',
      'error', 'Publier sur le Market demande un compte activé.');
  end if;

  select * into l from public.market_listings where id = p_id and seller_id = uid;
  if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
  if l.status not in ('draft','rejected') then return jsonb_build_object('success', false, 'error', 'Cette annonce est déjà en cours de vérification ou publiée.'); end if;
  if l.price_fcfa <= 0 then return jsonb_build_object('success', false, 'error', 'Indique un prix supérieur à 0.'); end if;
  if not exists (select 1 from public.market_listing_secrets where listing_id = p_id) then
    return jsonb_build_object('success', false, 'error', 'Ajoute au moins un moyen de contact (WhatsApp ou Telegram).'); end if;
  if not exists (select 1 from public.market_listing_secrets where listing_id = p_id and (contact_whatsapp is not null or contact_telegram is not null)) then
    return jsonb_build_object('success', false, 'error', 'Ajoute au moins un moyen de contact (WhatsApp ou Telegram).'); end if;

  update public.market_listings set status = 'pending', reject_reason = null, updated_at = now() where id = p_id;
  perform public.market_notify_admins('🛒 Annonce Market à valider', '« ' || left(l.title, 60) || ' » attend ta validation.', '/dashboard/admin/market');
  return jsonb_build_object('success', true, 'status', 'pending');
end;
$$;


-- Le vendeur récupère SA annonce complète (y compris ses coordonnées) pour la modifier
create or replace function public.market_my_listing(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); l record; s record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into l from public.market_listings where id = p_id and seller_id = uid;
  if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
  select * into s from public.market_listing_secrets where listing_id = p_id;
  return jsonb_build_object('success', true, 'listing', to_jsonb(l),
    'secrets', jsonb_build_object('whatsapp', s.contact_whatsapp, 'telegram', s.contact_telegram, 'transfer_info', s.transfer_info));
end;
$$;

-- Admin : approuver ou refuser
create or replace function public.admin_moderate_listing(p_id uuid, p_action text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record;
begin
  perform public.control_assert_admin();
  select * into l from public.market_listings where id = p_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
  if p_action = 'approve' then
    update public.market_listings set status = 'approved', reject_reason = null, updated_at = now() where id = p_id;
    insert into public.notifications (user_id, title, message, link)
    values (l.seller_id, '✅ Annonce publiée', '« ' || left(l.title, 60) || ' » est maintenant visible sur le Market.', '/dashboard/market');
  elsif p_action = 'reject' then
    update public.market_listings set status = 'rejected', reject_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 300), updated_at = now() where id = p_id;
    insert into public.notifications (user_id, title, message, link)
    values (l.seller_id, '❌ Annonce refusée', '« ' || left(l.title, 60) || ' » : ' || coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'non conforme') || '.', '/dashboard/market');
  else
    return jsonb_build_object('success', false, 'error', 'Action inconnue.');
  end if;
  perform public.control_log('market_' || p_action, null, jsonb_build_object('annonce', left(l.title, 60)));
  return jsonb_build_object('success', true);
end;
$$;

-- Liste publique (jamais de coordonnées)
create or replace function public.list_market(p_kind text default '', p_search text default '', p_sort text default 'new', p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v from (
    select l.id, l.kind, l.title, left(l.description, 220) as excerpt, l.price_fcfa, l.audience_count, l.images[1] as cover,
           l.affiliate_pct, l.sales_count, l.tags, l.created_at,
           coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Vendeur') as seller_name
      from public.market_listings l left join public.profiles p on p.id = l.seller_id
     where l.status = 'approved'
       and (coalesce(p_kind, '') = '' or l.kind = p_kind)
       and (coalesce(trim(p_search), '') = '' or l.title ilike '%' || trim(p_search) || '%' or l.description ilike '%' || trim(p_search) || '%')
     order by
       case when p_sort = 'price_asc' then l.price_fcfa end asc nulls last,
       case when p_sort = 'price_desc' then l.price_fcfa end desc nulls last,
       case when p_sort = 'audience' then l.audience_count end desc nulls last,
       case when p_sort = 'affiliate' then l.affiliate_pct end desc nulls last,
       case when p_sort = 'popular' then l.sales_count end desc nulls last,
       l.created_at desc
     limit greatest(1, least(coalesce(p_limit, 60), 200))
  ) t;
  return v;
end;
$$;

-- Fiche : coordonnées seulement pour le vendeur, l'affilié ou l'acheteur ayant une commande
create or replace function public.get_market_listing(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); l record; s record; v_order record; v_is_owner boolean; v_contacts jsonb;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into l from public.market_listings where id = p_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
  v_is_owner := l.seller_id = uid;
  if not (l.status = 'approved' or v_is_owner or public.is_admin()) then
    return jsonb_build_object('success', false, 'error', 'Annonce indisponible.'); end if;
  select * into s from public.market_listing_secrets where listing_id = p_id;
  select * into v_order from public.market_orders where listing_id = p_id and buyer_id = uid order by created_at desc limit 1;

  if v_is_owner or public.is_admin() or (v_order.id is not null and v_order.status in ('held','released','disputed')) then
    v_contacts := jsonb_build_object('whatsapp', s.contact_whatsapp, 'telegram', s.contact_telegram, 'transfer_info', s.transfer_info);
  end if;

  return jsonb_build_object('success', true,
    'listing', jsonb_build_object('id', l.id, 'kind', l.kind, 'title', l.title, 'description', l.description, 'included', l.included,
      'price_fcfa', l.price_fcfa, 'audience_count', l.audience_count, 'demo_url', l.demo_url, 'images', l.images, 'tags', l.tags,
      'affiliate_pct', l.affiliate_pct, 'sales_count', l.sales_count, 'status', l.status, 'reject_reason', l.reject_reason, 'seller_id', l.seller_id),
    'is_owner', v_is_owner,
    'my_order', case when v_order.id is null then null else jsonb_build_object('id', v_order.id, 'status', v_order.status, 'held_until', v_order.held_until) end,
    'contacts', v_contacts);
end;
$$;

-- Achat : débit immédiat, argent bloqué (séquestre), répartition calculée côté serveur
create or replace function public.buy_listing(p_id uuid, p_affiliate uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); cfg record; l record; b record; v_aff uuid := null;
  v_fee integer; v_aff_amt integer := 0; v_seller integer; v_order uuid;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.market_settings where id = 1;
  if not cfg.enabled then return jsonb_build_object('success', false, 'error', 'Le Market est fermé pour le moment.'); end if;
  select * into l from public.market_listings where id = p_id;
  if not found or l.status <> 'approved' then return jsonb_build_object('success', false, 'error', 'Annonce indisponible.'); end if;
  if l.seller_id = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas acheter ta propre annonce.'); end if;
  if exists (select 1 from public.market_orders where listing_id = p_id and buyer_id = uid and status in ('held','disputed')) then
    return jsonb_build_object('success', false, 'error', 'Tu as déjà une commande en cours pour cette annonce.'); end if;

  -- affiliation valide seulement si : affilié différent de l'acheteur et du vendeur, programme actif, et compte existant
  if p_affiliate is not null and l.affiliate_pct > 0 and p_affiliate <> uid and p_affiliate <> l.seller_id
     and exists (select 1 from public.profiles where id = p_affiliate) then
    v_aff := p_affiliate;
    v_aff_amt := floor(l.price_fcfa * l.affiliate_pct / 100.0)::int;
  end if;
  v_fee := floor(l.price_fcfa * cfg.fee_pct / 100.0)::int;
  v_seller := l.price_fcfa - v_fee - v_aff_amt;

  select id, balance into b from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable.'); end if;
  if coalesce(b.balance, 0) < l.price_fcfa then
    return jsonb_build_object('success', false, 'error', 'Solde insuffisant. Recharge ton compte pour acheter.', 'code', 'insufficient_funds'); end if;

  begin perform set_config('app.ledger_reason', 'achat_marche', true); exception when others then null; end;
  update public.profiles set balance = balance - l.price_fcfa where id = uid;

  insert into public.market_orders (listing_id, buyer_id, seller_id, affiliate_id, price, fee, affiliate_amount, seller_amount, held_until)
  values (p_id, uid, l.seller_id, v_aff, l.price_fcfa, v_fee, v_aff_amt, v_seller, now() + make_interval(hours => cfg.escrow_hours))
  returning id into v_order;

  update public.market_listings set sales_count = sales_count + 1 where id = p_id;

  insert into public.notifications (user_id, title, message, link) values
    (l.seller_id, '💰 Nouvelle vente Market', '« ' || left(l.title, 60) || ' » : ' || v_seller || ' FCFA bloqués jusqu''à confirmation (' || cfg.escrow_hours || ' h max).', '/dashboard/market'),
    (uid, '🛒 Achat confirmé', 'Tes coordonnées du vendeur sont disponibles dans ta commande. Confirme la réception quand tout est reçu.', '/dashboard/market');

  return jsonb_build_object('success', true, 'order_id', v_order, 'new_balance', b.balance - l.price_fcfa);
end;
$$;

-- Libération interne : crédite le vendeur et l'affilié
create or replace function public.market_release_internal(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o record; v_title text;
begin
  select * into o from public.market_orders where id = p_order for update;
  if not found or o.status not in ('held','disputed') then return; end if;
  select title into v_title from public.market_listings where id = o.listing_id;

  begin perform set_config('app.ledger_reason', 'produit_marche', true); exception when others then null; end;
  update public.profiles set balance = coalesce(balance, 0) + o.seller_amount where id = o.seller_id;
  if o.affiliate_id is not null and o.affiliate_amount > 0 then
    begin perform set_config('app.ledger_reason', 'affiliation_marche', true); exception when others then null; end;
    update public.profiles set balance = coalesce(balance, 0) + o.affiliate_amount where id = o.affiliate_id;
    insert into public.notifications (user_id, title, message, link)
    values (o.affiliate_id, '💸 Commission d''affiliation', '+' || o.affiliate_amount || ' FCFA grâce à la vente de « ' || left(coalesce(v_title, ''), 50) || ' ».', '/dashboard/market');
  end if;
  update public.market_orders set status = 'released', released_at = now() where id = p_order;
  insert into public.notifications (user_id, title, message, link)
  values (o.seller_id, '✅ Vente libérée', '+' || o.seller_amount || ' FCFA ont été ajoutés à ton solde.', '/dashboard/market');
end;
$$;
revoke all on function public.market_release_internal(uuid) from public, anon, authenticated;

-- L'acheteur confirme la réception
create or replace function public.confirm_order(p_order uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into o from public.market_orders where id = p_order;
  if not found or o.buyer_id <> uid then return jsonb_build_object('success', false, 'error', 'Commande introuvable.'); end if;
  if o.status <> 'held' then return jsonb_build_object('success', false, 'error', 'Cette commande ne peut plus être confirmée.'); end if;
  perform public.market_release_internal(p_order);
  return jsonb_build_object('success', true);
end;
$$;

-- Litige : possible seulement pendant la période de séquestre
create or replace function public.open_dispute(p_order uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if length(trim(coalesce(p_reason, ''))) < 10 or length(p_reason) > 500 then
    return jsonb_build_object('success', false, 'error', 'Explique le problème (10 à 500 caractères).'); end if;
  select * into o from public.market_orders where id = p_order;
  if not found or o.buyer_id <> uid then return jsonb_build_object('success', false, 'error', 'Commande introuvable.'); end if;
  if o.status <> 'held' or now() > o.held_until then
    return jsonb_build_object('success', false, 'error', 'Le délai de litige est dépassé ou la commande est déjà réglée.'); end if;
  update public.market_orders set status = 'disputed', dispute_reason = trim(p_reason) where id = p_order;
  perform public.market_notify_admins('⚖️ Litige Market', 'Un acheteur a ouvert un litige sur une commande.', '/dashboard/admin/market');
  insert into public.notifications (user_id, title, message, link)
  values (o.seller_id, '⚠️ Litige ouvert', 'L''acheteur a ouvert un litige. L''équipe XAFEARN va examiner la commande.', '/dashboard/market');
  return jsonb_build_object('success', true);
end;
$$;

-- Libération automatique à l'échéance (tâche planifiée)
create or replace function public.market_auto_release()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.market_orders where status = 'held' and held_until <= now() loop
    perform public.market_release_internal(r.id);
  end loop;
end;
$$;
revoke all on function public.market_auto_release() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('xafearn-market-release') where exists (select 1 from cron.job where jobname = 'xafearn-market-release');
  perform cron.schedule('xafearn-market-release', '*/10 * * * *', 'select public.market_auto_release()');
exception when others then
  raise notice 'pg_cron non activé : active l''extension puis relance ce bloc (libération auto désactivée).';
end $$;

-- Admin : trancher un litige
create or replace function public.admin_resolve_dispute(p_order uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o record;
begin
  perform public.control_assert_admin();
  select * into o from public.market_orders where id = p_order for update;
  if not found or o.status <> 'disputed' then return jsonb_build_object('success', false, 'error', 'Aucun litige ouvert sur cette commande.'); end if;
  if p_decision = 'refund' then
    begin perform set_config('app.ledger_reason', 'remboursement_marche', true); exception when others then null; end;
    update public.profiles set balance = coalesce(balance, 0) + o.price where id = o.buyer_id;
    update public.market_orders set status = 'refunded', released_at = now() where id = p_order;
    insert into public.notifications (user_id, title, message, link) values
      (o.buyer_id, '↩️ Remboursement', 'Le litige a été tranché : ' || o.price || ' FCFA ont été recrédités.', '/dashboard/market'),
      (o.seller_id, '⚖️ Litige tranché', 'Le litige a été tranché en faveur de l''acheteur.', '/dashboard/market');
  elsif p_decision = 'release' then
    perform public.market_release_internal(p_order);
    insert into public.notifications (user_id, title, message, link) values
      (o.buyer_id, '⚖️ Litige tranché', 'Le litige a été tranché en faveur du vendeur.', '/dashboard/market');
  else
    return jsonb_build_object('success', false, 'error', 'Décision inconnue.');
  end if;
  perform public.control_log('market_litige_' || p_decision, null, jsonb_build_object('commande', p_order));
  return jsonb_build_object('success', true);
end;
$$;

-- Mes annonces, mes achats, mes ventes et mes gains d'affiliation
create or replace function public.my_market()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  return jsonb_build_object('success', true,
    'listings', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'kind', l.kind, 'status', l.status, 'price_fcfa', l.price_fcfa,
                         'sales_count', l.sales_count, 'reject_reason', l.reject_reason, 'affiliate_pct', l.affiliate_pct) order by l.updated_at desc)
                          from public.market_listings l where l.seller_id = uid), '[]'::jsonb),
    'purchases', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'listing_id', o.listing_id, 'title', l.title, 'price', o.price, 'status', o.status, 'held_until', o.held_until, 'created_at', o.created_at) order by o.created_at desc)
                            from public.market_orders o join public.market_listings l on l.id = o.listing_id where o.buyer_id = uid), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', l.title, 'seller_amount', o.seller_amount, 'status', o.status, 'held_until', o.held_until, 'created_at', o.created_at) order by o.created_at desc)
                        from public.market_orders o join public.market_listings l on l.id = o.listing_id where o.seller_id = uid), '[]'::jsonb),
    'affiliate', jsonb_build_object(
        'earned', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'released'), 0),
        'pending', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'held'), 0),
        'sales', (select count(*) from public.market_orders where affiliate_id = uid and status = 'released')),
    'settings', (select jsonb_build_object('fee_pct', fee_pct, 'affiliate_max_pct', affiliate_max_pct, 'escrow_hours', escrow_hours, 'premium_required', premium_required, 'enabled', enabled)
                   from public.market_settings where id = 1));
end;
$$;

-- Admin : tableau de bord et réglages
create or replace function public.admin_market_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.market_settings s where id = 1),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'kind', l.kind, 'price_fcfa', l.price_fcfa, 'affiliate_pct', l.affiliate_pct,
                 'description', l.description, 'included', l.included, 'demo_url', l.demo_url, 'images', l.images, 'seller', coalesce(p.full_name, 'Sans nom')) order by l.created_at)
               from public.market_listings l left join public.profiles p on p.id = l.seller_id where l.status = 'pending'), '[]'::jsonb),
    'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', l.title, 'price', o.price, 'reason', o.dispute_reason, 'buyer', coalesce(b.full_name, 'Acheteur'), 'seller', coalesce(s.full_name, 'Vendeur')) order by o.created_at)
               from public.market_orders o join public.market_listings l on l.id = o.listing_id
               left join public.profiles b on b.id = o.buyer_id left join public.profiles s on s.id = o.seller_id where o.status = 'disputed'), '[]'::jsonb),
    'stats', jsonb_build_object(
        'orders', (select count(*) from public.market_orders),
        'volume', coalesce((select sum(price) from public.market_orders where status in ('held','released','disputed')), 0),
        'fees', coalesce((select sum(fee) from public.market_orders where status in ('held','released','disputed')), 0),
        'held', coalesce((select sum(seller_amount + affiliate_amount) from public.market_orders where status = 'held'), 0),
        'approved', (select count(*) from public.market_listings where status = 'approved')));
end;
$$;

create or replace function public.admin_save_market_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  begin
    update public.market_settings set
      enabled = coalesce((p ->> 'enabled')::boolean, enabled),
      premium_required = coalesce((p ->> 'premium_required')::boolean, premium_required),
      fee_pct = coalesce((p ->> 'fee_pct')::int, fee_pct),
      affiliate_max_pct = coalesce((p ->> 'affiliate_max_pct')::int, affiliate_max_pct),
      escrow_hours = coalesce((p ->> 'escrow_hours')::int, escrow_hours),
      max_active_listings = coalesce((p ->> 'max_active_listings')::int, max_active_listings),
      updated_at = now()
    where id = 1;
  exception when others then
    return jsonb_build_object('success', false, 'error', 'Valeurs invalides : ' || sqlerrm);
  end;
  perform public.control_log('market_reglages', null, p);
  return jsonb_build_object('success', true);
end;
$$;

-- 5) Droits
do $$
declare f text;
begin
  foreach f in array array[
    'market_save_draft(uuid,text,text,text,integer,integer,text,text,text[],text[],integer,text,text,text)',
    'market_submit(uuid)', 'admin_moderate_listing(uuid,text,text)', 'list_market(text,text,text,integer)',
    'get_market_listing(uuid)', 'buy_listing(uuid,uuid)', 'confirm_order(uuid)', 'open_dispute(uuid,text)',
    'my_market()', 'market_my_listing(uuid)', 'admin_market_overview()', 'admin_save_market_settings(jsonb)', 'admin_resolve_dispute(uuid,text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
