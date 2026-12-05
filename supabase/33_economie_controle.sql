-- =====================================================================
-- XAFEARN — ÉCONOMIE : réglages admin, limites, promotion Market, cagnotte, tableau de bord des gains
-- À lancer APRÈS 10, 25 et 28. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- Principe : l'app ne distribue jamais plus qu'elle n'a encaissé pour la cagnotte.
-- =====================================================================

-- 1) Réglages économiques (un enregistrement par module, modifiable par l'admin)
create table if not exists public.economy_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.economy_settings enable row level security;
insert into public.economy_settings (key, value) values
  ('formations', '{"enabled": true, "max_per_user": 2, "free_lessons": 5}'),
  ('market',     '{"enabled": true, "free_listings": 1, "promo_jetons": 500, "promo_hours": 24}'),
  ('cagnotte',   '{"enabled": true, "entry_jetons": 50, "fee_pct": 20, "winners_count": 5, "winners_share_pct": 80, "consolation_count": 50, "max_entries_per_user": 1}')
on conflict (key) do nothing;

create or replace function public.econ_get(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select value from public.economy_settings where key = p_key;
$$;
revoke all on function public.econ_get(text) from public, anon, authenticated;

-- 2) FORMATIONS : nombre maximum par personne (les 5 premières leçons gratuites viennent des réglages formations)
create or replace function public.series_limit_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_max integer; v_count integer;
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  cfg := public.econ_get('formations');
  if coalesce((cfg ->> 'enabled')::boolean, true) is false then
    raise exception 'La création de formations est suspendue pour le moment.'; end if;
  v_max := coalesce((cfg ->> 'max_per_user')::int, 2);
  select count(*) into v_count from public.series where creator_id = new.creator_id;
  if v_count >= v_max then
    raise exception 'Tu as atteint la limite de % formations.', v_max; end if;
  return new;
end;
$$;
revoke all on function public.series_limit_guard() from public, anon, authenticated;
drop trigger if exists series_limit_guard on public.series;
create trigger series_limit_guard before insert on public.series for each row execute function public.series_limit_guard();

update public.formation_settings set free_lessons = 5 where id = 1 and free_lessons < 5;

-- 3) MARKET : 1 annonce gratuite sans Premium, le reste demande l'activation ; mise en avant payée en jetons
alter table public.market_listings add column if not exists promoted_until timestamptz;

create or replace function public.market_submit(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cfg record; me record; l record; v_active integer; v_free integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.market_settings where id = 1;
  select id, role, is_admin, is_premium into me from public.profiles where id = uid;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;
  select * into l from public.market_listings where id = p_id and seller_id = uid;
  if not found then return jsonb_build_object('success', false, 'error', 'Annonce introuvable.'); end if;
  if l.status not in ('draft','rejected') then return jsonb_build_object('success', false, 'error', 'Cette annonce est déjà en cours de vérification ou publiée.'); end if;

  -- limite gratuite : sans Premium, une seule annonce active
  select count(*) into v_active from public.market_listings where seller_id = uid and status in ('pending','approved') and id <> p_id;
  v_free := coalesce((public.econ_get('market') ->> 'free_listings')::int, 1);
  if cfg.premium_required and not (coalesce(me.is_premium, false) or me.role = 'admin' or coalesce(me.is_admin, false))
     and v_active >= v_free then
    return jsonb_build_object('success', false, 'code', 'premium_required',
      'error', 'Tu as déjà ' || v_free || ' annonce(s) gratuite(s). Active ton compte pour en publier davantage.');
  end if;

  if l.price_fcfa <= 0 then return jsonb_build_object('success', false, 'error', 'Indique un prix supérieur à 0.'); end if;
  if not exists (select 1 from public.market_listing_secrets where listing_id = p_id and (contact_whatsapp is not null or contact_telegram is not null)) then
    return jsonb_build_object('success', false, 'error', 'Ajoute au moins un moyen de contact (WhatsApp ou Telegram).'); end if;

  update public.market_listings set status = 'pending', reject_reason = null, updated_at = now() where id = p_id;
  perform public.market_notify_admins('🛒 Annonce Market à valider', '« ' || left(l.title, 60) || ' » attend ta validation.', '/dashboard/admin/market');
  return jsonb_build_object('success', true, 'status', 'pending');
end;
$$;

-- Mise en avant payée en jetons (le montant est fixé par l'admin)
create or replace function public.market_promote(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cfg jsonb; l record; b record; v_price integer; v_hours integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  cfg := public.econ_get('market');
  if coalesce((cfg ->> 'enabled')::boolean, true) is false then return jsonb_build_object('success', false, 'error', 'Le Market est fermé.'); end if;
  v_price := coalesce((cfg ->> 'promo_jetons')::int, 500);
  v_hours := coalesce((cfg ->> 'promo_hours')::int, 24);
  select * into l from public.market_listings where id = p_id and seller_id = uid;
  if not found or l.status <> 'approved' then return jsonb_build_object('success', false, 'error', 'Seule une annonce publiée peut être mise en avant.'); end if;
  select id, coins_balance into b from public.profiles where id = uid for update;
  if coalesce(b.coins_balance, 0) < v_price then return jsonb_build_object('success', false, 'error', 'Jetons insuffisants (' || v_price || ' jetons requis).', 'code', 'insufficient_coins'); end if;
  begin perform set_config('app.ledger_reason', 'promotion_market', true); exception when others then null; end;
  update public.profiles set coins_balance = coins_balance - v_price where id = uid;
  update public.market_listings set promoted_until = greatest(coalesce(promoted_until, now()), now()) + make_interval(hours => v_hours) where id = p_id;
  insert into public.market_promotions (listing_id, user_id, coins_spent) values (p_id, uid, v_price);
  perform public.control_log('market_promotion', null, jsonb_build_object('annonce', p_id, 'jetons', v_price));
  return jsonb_build_object('success', true, 'promoted_hours', v_hours, 'jetons', v_price);
end;
$$;

-- Liste : les annonces mises en avant apparaissent en premier
create or replace function public.list_market(p_kind text default '', p_search text default '', p_sort text default 'new', p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v from (
    select l.id, l.kind, l.title, left(l.description, 220) as excerpt, l.price_fcfa, l.audience_count, l.images[1] as cover,
           l.affiliate_pct, l.sales_count, l.tags, l.created_at, (l.promoted_until is not null and l.promoted_until > now()) as promoted,
           coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Vendeur') as seller_name
      from public.market_listings l left join public.profiles p on p.id = l.seller_id
     where l.status = 'approved'
       and (coalesce(p_kind, '') = '' or l.kind = p_kind)
       and (coalesce(trim(p_search), '') = '' or l.title ilike '%' || trim(p_search) || '%' or l.description ilike '%' || trim(p_search) || '%')
     order by (l.promoted_until is not null and l.promoted_until > now()) desc,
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

create table if not exists public.market_promotions (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null,
  user_id     uuid not null,
  coins_spent integer not null check (coins_spent >= 0),
  created_at  timestamptz not null default now()
);
alter table public.market_promotions enable row level security;
drop policy if exists "promotions_own" on public.market_promotions;
create policy "promotions_own" on public.market_promotions for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- 4) CAGNOTTE : les participants paient une entrée en jetons ; l'app garde des frais ; les gagnants se partagent la part fixée ; les autres reçoivent une récompense
create table if not exists public.cagnottes (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (char_length(title) between 3 and 80),
  description        text not null default '' check (char_length(description) <= 1000),
  status             text not null default 'draft' check (status in ('draft','open','closed','drawn','cancelled')),
  entry_jetons       integer not null check (entry_jetons between 1 and 100000),
  fee_pct            integer not null check (fee_pct between 0 and 90),
  winners_count      integer not null check (winners_count between 1 and 100),
  winners_share_pct  integer not null check (winners_share_pct between 0 and 100),
  consolation_title  text,
  consolation_link   text check (consolation_link is null or consolation_link ~* '^https://'),
  consolation_count  integer not null default 0 check (consolation_count >= 0),
  ends_at            timestamptz not null,
  drawn_at           timestamptz,
  created_at         timestamptz not null default now()
);
create table if not exists public.cagnotte_entries (
  cagnotte_id uuid not null references public.cagnottes(id) on delete cascade,
  user_id     uuid not null,
  created_at  timestamptz not null default now(),
  primary key (cagnotte_id, user_id)
);
create table if not exists public.cagnotte_rewards (
  id           uuid primary key default gen_random_uuid(),
  cagnotte_id  uuid not null references public.cagnottes(id) on delete cascade,
  user_id      uuid not null,
  kind         text not null check (kind in ('winner','consolation')),
  jetons       integer not null default 0 check (jetons >= 0),
  item_title   text,
  item_link    text,
  created_at   timestamptz not null default now()
);
alter table public.cagnottes enable row level security;
alter table public.cagnotte_entries enable row level security;
alter table public.cagnotte_rewards enable row level security;
drop policy if exists "cagnottes_select" on public.cagnottes;
create policy "cagnottes_select" on public.cagnottes for select to authenticated using (status <> 'draft' or public.is_admin());
drop policy if exists "cagnotte_entries_own" on public.cagnotte_entries;
create policy "cagnotte_entries_own" on public.cagnotte_entries for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "cagnotte_rewards_own" on public.cagnotte_rewards;
create policy "cagnotte_rewards_own" on public.cagnotte_rewards for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Participer : entrée payée en jetons, une seule fois
create or replace function public.cagnotte_join(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c record; b record; cfg jsonb; v_cnt integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  cfg := public.econ_get('cagnotte');
  if coalesce((cfg ->> 'enabled')::boolean, true) is false then return jsonb_build_object('success', false, 'error', 'Les cagnottes sont suspendues.'); end if;
  select * into c from public.cagnottes where id = p_id;
  if not found or c.status <> 'open' or c.ends_at <= now() then return jsonb_build_object('success', false, 'error', 'Cette cagnotte n''est pas ouverte.'); end if;
  if exists (select 1 from public.cagnotte_entries where cagnotte_id = p_id and user_id = uid) then
    return jsonb_build_object('success', false, 'error', 'Tu participes déjà à cette cagnotte.'); end if;
  select count(*) into v_cnt from public.cagnotte_entries e join public.cagnottes x on x.id = e.cagnotte_id
   where e.user_id = uid and x.status = 'open';
  if v_cnt >= coalesce((cfg ->> 'max_entries_per_user')::int, 1) then
    return jsonb_build_object('success', false, 'error', 'Tu participes déjà à une cagnotte en cours.'); end if;
  select id, coins_balance into b from public.profiles where id = uid for update;
  if coalesce(b.coins_balance, 0) < c.entry_jetons then
    return jsonb_build_object('success', false, 'error', 'Jetons insuffisants (' || c.entry_jetons || ' requis).', 'code', 'insufficient_coins'); end if;
  begin perform set_config('app.ledger_reason', 'cagnotte_entree', true); exception when others then null; end;
  update public.profiles set coins_balance = coins_balance - c.entry_jetons where id = uid;
  insert into public.cagnotte_entries (cagnotte_id, user_id) values (p_id, uid);
  return jsonb_build_object('success', true);
end;
$$;

-- Tirage : tout est calculé par le serveur ; les paiements ne dépassent jamais la part distribuable
create or replace function public.admin_cagnotte_draw(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; v_entries integer; v_collected bigint; v_net bigint; v_pool_winners bigint; v_each bigint;
        r record; v_paid bigint := 0; v_cons integer := 0;
begin
  perform public.control_assert_admin();
  select * into c from public.cagnottes where id = p_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Cagnotte introuvable.'); end if;
  if c.status <> 'closed' then return jsonb_build_object('success', false, 'error', 'Ferme la cagnotte avant le tirage.'); end if;
  select count(*) into v_entries from public.cagnotte_entries where cagnotte_id = p_id;
  v_collected := v_entries::bigint * c.entry_jetons;
  v_net := floor(v_collected * (100 - c.fee_pct) / 100.0);
  v_pool_winners := floor(v_net * c.winners_share_pct / 100.0);
  if v_entries = 0 then
    update public.cagnottes set status = 'drawn', drawn_at = now() where id = p_id;
    return jsonb_build_object('success', true, 'winners', 0);
  end if;

  -- gagnants tirés au sort (aléatoire serveur)
  v_each := case when least(c.winners_count, v_entries) > 0 then floor(v_pool_winners / least(c.winners_count, v_entries)) else 0 end;
  for r in select user_id from public.cagnotte_entries where cagnotte_id = p_id order by random() limit c.winners_count loop
    insert into public.cagnotte_rewards (cagnotte_id, user_id, kind, jetons) values (p_id, r.user_id, 'winner', v_each);
    begin perform set_config('app.ledger_reason', 'cagnotte_gain', true); exception when others then null; end;
    update public.profiles set coins_balance = coins_balance + v_each where id = r.user_id;
    insert into public.notifications (user_id, title, message, link)
    values (r.user_id, '🏆 Tu as gagné la cagnotte', '+' || v_each || ' jetons pour « ' || left(c.title, 60) || ' ».', '/dashboard/cagnotte');
    v_paid := v_paid + v_each;
  end loop;

  -- récompenses de consolation (non financières) pour les autres participants
  for r in select e.user_id from public.cagnotte_entries e
            where e.cagnotte_id = p_id and not exists (select 1 from public.cagnotte_rewards w where w.cagnotte_id = p_id and w.user_id = e.user_id)
            order by random() limit c.consolation_count loop
    insert into public.cagnotte_rewards (cagnotte_id, user_id, kind, item_title, item_link)
    values (p_id, r.user_id, 'consolation', c.consolation_title, c.consolation_link);
    insert into public.notifications (user_id, title, message, link)
    values (r.user_id, '🎁 Récompense de la cagnotte', coalesce(c.consolation_title, 'Une récompense t''attend') || '.', '/dashboard/cagnotte');
    v_cons := v_cons + 1;
  end loop;

  update public.cagnottes set status = 'drawn', drawn_at = now() where id = p_id;
  perform public.control_log('cagnotte_tirage', null, jsonb_build_object('cagnotte', p_id, 'entrees', v_entries, 'jetons_verses', v_paid));
  return jsonb_build_object('success', true, 'entries', v_entries, 'collected', v_collected, 'paid_out', v_paid,
                            'kept_by_app', v_collected - v_paid, 'consolations', v_cons);
end;
$$;

-- Créer, ouvrir, fermer une cagnotte (admin)
create or replace function public.admin_cagnotte_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  perform public.control_assert_admin();
  if v_id is null then
    insert into public.cagnottes (title, description, status, entry_jetons, fee_pct, winners_count, winners_share_pct,
      consolation_title, consolation_link, consolation_count, ends_at)
    values (trim(p ->> 'title'), coalesce(p ->> 'description', ''), 'draft', (p ->> 'entry_jetons')::int, (p ->> 'fee_pct')::int,
      (p ->> 'winners_count')::int, (p ->> 'winners_share_pct')::int, nullif(p ->> 'consolation_title', ''),
      nullif(p ->> 'consolation_link', ''), coalesce((p ->> 'consolation_count')::int, 0), (p ->> 'ends_at')::timestamptz)
    returning id into v_id;
  else
    update public.cagnottes set title = trim(p ->> 'title'), description = coalesce(p ->> 'description', ''),
      entry_jetons = (p ->> 'entry_jetons')::int, fee_pct = (p ->> 'fee_pct')::int, winners_count = (p ->> 'winners_count')::int,
      winners_share_pct = (p ->> 'winners_share_pct')::int, consolation_title = nullif(p ->> 'consolation_title', ''),
      consolation_link = nullif(p ->> 'consolation_link', ''), consolation_count = coalesce((p ->> 'consolation_count')::int, 0),
      ends_at = (p ->> 'ends_at')::timestamptz
    where id = v_id and status in ('draft','open');
  end if;
  perform public.control_log('cagnotte_reglages', null, jsonb_build_object('cagnotte', v_id));
  return jsonb_build_object('success', true, 'id', v_id);
exception when others then
  return jsonb_build_object('success', false, 'error', 'Valeurs invalides : ' || sqlerrm);
end;
$$;

create or replace function public.admin_cagnotte_set_status(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  if p_status not in ('open','closed','cancelled') then return jsonb_build_object('success', false, 'error', 'Statut inconnu.'); end if;
  update public.cagnottes set status = p_status where id = p_id and status in ('draft','open','closed');
  if not found then return jsonb_build_object('success', false, 'error', 'Changement impossible.'); end if;
  perform public.control_log('cagnotte_statut', null, jsonb_build_object('cagnotte', p_id, 'statut', p_status));
  return jsonb_build_object('success', true);
end;
$$;

-- Vue membre : cagnottes ouvertes et résultats
create or replace function public.list_cagnottes()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'description', c.description, 'status', c.status,
           'entry_jetons', c.entry_jetons, 'ends_at', c.ends_at, 'winners_count', c.winners_count,
           'entries', (select count(*) from public.cagnotte_entries e where e.cagnotte_id = c.id),
           'joined', exists (select 1 from public.cagnotte_entries e where e.cagnotte_id = c.id and e.user_id = auth.uid()),
           'my_reward', (select jsonb_build_object('kind', r.kind, 'jetons', r.jetons, 'item_title', r.item_title, 'item_link', r.item_link)
                           from public.cagnotte_rewards r where r.cagnotte_id = c.id and r.user_id = auth.uid() limit 1))
           order by c.ends_at desc), '[]'::jsonb)
  from public.cagnottes c where c.status <> 'draft';
$$;

-- 5) TABLEAU DE BORD DES GAINS (admin)
create or replace function public.admin_economy_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_fcfa_market bigint; v_fcfa_recharge bigint; v_jet_courses bigint; v_jet_cagnotte_fees bigint;
        v_jet_promo bigint; v_jet_cagnotte_paid bigint; v_jet_cagnotte_in bigint; v_jet_entrees bigint;
begin
  perform public.control_assert_admin();
  -- FCFA encaissés
  select coalesce(sum(fee), 0) into v_fcfa_market from public.market_orders where status in ('held','released','disputed');
  select coalesce(sum(amount_fcfa), 0) into v_fcfa_recharge from public.payment_requests where status = 'validated';
  -- Jetons encaissés : commissions formations, mises en avant, entrées de cagnotte
  select coalesce(sum(commission), 0) into v_jet_courses from public.course_sales;
  select coalesce(sum(coins_spent), 0) into v_jet_promo from public.market_promotions;
  select count(*) * coalesce(max(c.entry_jetons), 0) into v_jet_entrees from public.cagnotte_entries e join public.cagnottes c on c.id = e.cagnotte_id;
  v_jet_cagnotte_in := v_jet_entrees;
  -- Frais gardés sur les cagnottes : part non distribuée
  select coalesce(sum(floor(x.entrees * x.entry * x.fee / 100.0)), 0) into v_jet_cagnotte_fees from (
    select c.id, count(e.user_id) as entrees, c.entry_jetons as entry, c.fee_pct as fee
      from public.cagnottes c left join public.cagnotte_entries e on e.cagnotte_id = c.id group by c.id) x;
  -- Jetons versés aux gagnants
  select coalesce(sum(jetons), 0) into v_jet_cagnotte_paid from public.cagnotte_rewards where kind = 'winner';
  return jsonb_build_object(
    'fcfa', jsonb_build_object('frais_market', v_fcfa_market, 'recharges_validees', v_fcfa_recharge),
    'jetons', jsonb_build_object('commissions_formations', v_jet_courses, 'mises_en_avant', v_jet_promo,
      'entrees_cagnottes', v_jet_cagnotte_in, 'frais_cagnottes', v_jet_cagnotte_fees, 'verse_gagnants', v_jet_cagnotte_paid,
      'part_distribuee_pct', case when v_jet_cagnotte_in > 0 then round(v_jet_cagnotte_paid * 100.0 / v_jet_cagnotte_in, 1) else 0 end),
    'alertes', jsonb_build_array(
      case when v_jet_cagnotte_paid > v_jet_cagnotte_in then 'Attention : les gains dépassent ce qui a été encaissé en cagnotte.' end));
end;
$$;

-- Réglages économiques (admin)
create or replace function public.admin_economy_save(p_key text, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  if p_key not in ('formations','market','cagnotte') then return jsonb_build_object('success', false, 'error', 'Module inconnu.'); end if;
  update public.economy_settings set value = value || p, updated_at = now() where key = p_key;
  perform public.control_log('economie_reglages', null, jsonb_build_object('module', p_key));
  return jsonb_build_object('success', true);
end;
$$;

-- 6) Droits
do $$
declare f text;
begin
  foreach f in array array['market_submit(uuid)', 'market_promote(uuid)', 'list_market(text,text,text,integer)', 'cagnotte_join(uuid)', 'list_cagnottes()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['admin_cagnotte_draw(uuid)', 'admin_cagnotte_save(jsonb)', 'admin_cagnotte_set_status(uuid,text)', 'admin_economy_overview()', 'admin_economy_save(text,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Lecture des réglages économiques : admin seulement
drop policy if exists "economy_settings_admin_read" on public.economy_settings;
create policy "economy_settings_admin_read" on public.economy_settings for select to authenticated using (public.is_admin());
grant select on public.economy_settings to authenticated;
