-- =====================================================================
-- XAFEARN — FORMATIONS (les « séries » deviennent des formations vendues leçon par leçon)
-- Supabase > SQL Editor > coller TOUT > Run. À lancer APRÈS 10 (tour de contrôle) et 17 (notifications).
-- Ne supprime aucune donnée : les séries existantes deviennent des formations déjà validées.
--
-- QUI PAIE QUI : l'élève paie en jetons -> le formateur reçoit le prix moins la commission de la plateforme
--                (réglable par l'admin, par défaut 20 %). Rien ne sort de ta poche : la commission est ta marge.
-- CONTRÔLE ADMIN : validation avant publication, commission (globale ou par formation), remise « formation complète »,
--                prix min/max, leçons gratuites, catégories, mise en avant, suspension, suppression, avis, textes.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 0) Vérifications : on s'arrête avec un message clair si quelque chose manque (rien n'est modifié)
-- ─────────────────────────────────────────────────────────────────────
do $$
declare r record; missing text := '';
begin
  for r in select * from (values
      ('series','id'),('series','creator_id'),('series','title'),('series','description'),('series','cover_url'),
      ('series','category'),('series','content_type'),('series','is_published'),('series','total_earnings'),('series','created_at'),
      ('episodes','id'),('episodes','series_id'),('episodes','episode_number'),('episodes','title'),('episodes','is_free'),
      ('episodes','price_in_coins'),('episodes','content_text'),('episodes','content_media_url'),('episodes','views_count'),
      ('episode_unlocks','user_id'),('episode_unlocks','episode_id'),
      ('series_favorites','user_id'),('series_favorites','series_id'),
      ('profiles','id'),('profiles','full_name'),('profiles','coins_balance'),
      ('notifications','user_id'),('notifications','title'),('notifications','message'),('notifications','link')
    ) as v(t, c)
  loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.t and column_name = r.c) then
      missing := missing || r.t || '.' || r.c || '  ';
    end if;
  end loop;

  for r in select column_name from information_schema.columns
            where table_schema = 'public' and table_name = 'episode_unlocks' and is_nullable = 'NO'
              and column_default is null and is_identity = 'NO' and column_name not in ('user_id', 'episode_id')
  loop
    missing := missing || 'episode_unlocks.' || r.column_name || ' (obligatoire, sans valeur par défaut)  ';
  end loop;

  if to_regprocedure('public.control_assert_admin()') is null then missing := missing || 'fonction control_assert_admin (lance 10_tour_de_controle.sql)  '; end if;
  if to_regprocedure('public.control_log(text,uuid[],jsonb)') is null then missing := missing || 'fonction control_log (lance 10_tour_de_controle.sql)  '; end if;

  if missing <> '' then
    raise exception 'ARRÊT — éléments introuvables ou incompatibles : %  — copie ce message à l''assistant, rien n''a été modifié.', missing;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 1) Nouvelles colonnes (formations et leçons)
-- ─────────────────────────────────────────────────────────────────────
alter table public.series
  add column if not exists level                text    not null default 'tous',
  add column if not exists language             text    not null default 'fr',
  add column if not exists objectives           text,
  add column if not exists requirements         text,
  add column if not exists featured             boolean not null default false,
  add column if not exists moderation_status    text    not null default 'approved',
  add column if not exists rejection_reason     text,
  add column if not exists students_count       integer not null default 0,
  add column if not exists sales_count          integer not null default 0,
  add column if not exists rating_avg           numeric(3,2) not null default 0,
  add column if not exists rating_count         integer not null default 0,
  add column if not exists commission_pct       integer,
  add column if not exists bundle_discount_pct  integer;

alter table public.episodes
  add column if not exists duration_minutes integer,
  add column if not exists resource_url     text,
  add column if not exists summary          text;

do $$ begin
  alter table public.series add constraint series_moderation_chk check (moderation_status in ('approved', 'pending', 'rejected', 'suspended'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.series add constraint series_level_chk check (level in ('debutant', 'intermediaire', 'avance', 'tous'));
exception when duplicate_object then null; end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 2) Réglages (une seule ligne, modifiable par l'admin)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.formation_settings (
  id                   integer primary key default 1 check (id = 1),
  enabled              boolean not null default true,
  require_approval     boolean not null default true,
  commission_pct       integer not null default 20 check (commission_pct between 0 and 90),
  bundle_discount_pct  integer not null default 15 check (bundle_discount_pct between 0 and 90),
  free_lessons         integer not null default 2  check (free_lessons between 0 and 20),
  min_price            integer not null default 3  check (min_price >= 0),
  max_price            integer not null default 500 check (max_price >= 1),
  max_video_minutes    integer not null default 59 check (max_video_minutes between 1 and 600),
  reviews_enabled      boolean not null default true,
  certificates_enabled boolean not null default true,
  notify_students      boolean not null default true,
  categories           text[]  not null default array[
    'Business & Entrepreneuriat', 'Marketing digital', 'Vente & Négociation', 'Finance & Investissement',
    'Informatique & Programmation', 'Design & Création', 'Réseaux sociaux', 'Langues',
    'Développement personnel', 'Santé & Bien-être', 'Cuisine', 'Beauté & Mode', 'Agriculture',
    'Éducation & Examens', 'Général'],
  title                text    not null default 'Formations',
  subtitle             text    not null default 'Apprends, enseigne et gagne',
  updated_at           timestamptz not null default now()
);
insert into public.formation_settings (id) values (1) on conflict (id) do nothing;
alter table public.formation_settings enable row level security;   -- aucune policy : accès par les fonctions

-- ─────────────────────────────────────────────────────────────────────
-- 3) Avis, progression, ventes, certificats
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.course_reviews (
  id         uuid primary key default gen_random_uuid(),
  series_id  uuid not null,
  user_id    uuid not null,
  rating     integer not null check (rating between 1 and 5),
  comment    text,
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (series_id, user_id)
);
create index if not exists course_reviews_series_idx on public.course_reviews (series_id, created_at desc);
alter table public.course_reviews enable row level security;

create table if not exists public.lesson_progress (
  user_id      uuid not null,
  episode_id   uuid not null,
  series_id    uuid not null,
  completed_at timestamptz not null default now(),
  primary key (user_id, episode_id)
);
create index if not exists lesson_progress_series_idx on public.lesson_progress (user_id, series_id);
alter table public.lesson_progress enable row level security;
drop policy if exists "progress_select_own" on public.lesson_progress;
create policy "progress_select_own" on public.lesson_progress for select to authenticated using (user_id = auth.uid());

create table if not exists public.course_sales (
  id          uuid primary key default gen_random_uuid(),
  series_id   uuid not null,
  episode_id  uuid,
  buyer_id    uuid not null,
  seller_id   uuid not null,
  kind        text not null default 'lesson' check (kind in ('lesson', 'bundle')),
  gross       integer not null,
  commission  integer not null,
  net         integer not null,
  created_at  timestamptz not null default now()
);
create index if not exists course_sales_seller_idx on public.course_sales (seller_id, created_at desc);
create index if not exists course_sales_series_idx on public.course_sales (series_id);
alter table public.course_sales enable row level security;
drop policy if exists "sales_select_parties" on public.course_sales;
create policy "sales_select_parties" on public.course_sales for select to authenticated using (seller_id = auth.uid() or buyer_id = auth.uid());

create table if not exists public.course_certificates (
  code       text primary key,
  series_id  uuid not null,
  user_id    uuid not null,
  user_name  text not null,
  created_at timestamptz not null default now(),
  unique (series_id, user_id)
);
alter table public.course_certificates enable row level security;
drop policy if exists "certs_select_own" on public.course_certificates;
create policy "certs_select_own" on public.course_certificates for select to authenticated using (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────
-- 4) Fonctions internes
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.fm_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p
                  where p.id = auth.uid() and (p.role = 'admin' or coalesce((to_jsonb(p) ->> 'is_admin')::boolean, false)));
$$;

create or replace function public.fm_visible(s public.series)
returns boolean
language sql
immutable
as $$ select s.is_published and s.moderation_status = 'approved'; $$;

-- La personne peut-elle lire cette leçon ? (gratuite, achetée, ou formateur / admin)
create or replace function public.fm_can_access(p_uid uuid, p_episode_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare e record; s record;
begin
  select * into e from public.episodes where id = p_episode_id;
  if not found then return false; end if;
  select * into s from public.series where id = e.series_id;
  if not found then return false; end if;
  if s.creator_id = p_uid or public.fm_is_admin() then return true; end if;
  if not (s.is_published and s.moderation_status = 'approved') then return false; end if;
  if e.is_free or coalesce(e.price_in_coins, 0) = 0 then return true; end if;
  return exists (select 1 from public.episode_unlocks u where u.user_id = p_uid and u.episode_id = e.id);
end;
$$;
revoke all on function public.fm_can_access(uuid, uuid) from public, anon, authenticated;

create or replace function public.fm_notify_admins(p_title text, p_msg text, p_link text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, title, message, link)
  select p.id, p_title, p_msg, p_link from public.profiles p
   where p.role = 'admin' or coalesce((to_jsonb(p) ->> 'is_admin')::boolean, false);
$$;
revoke all on function public.fm_notify_admins(text, text, text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 5) Gardes : un formateur ne peut pas se valider lui-même, gonfler ses gains ou contourner les prix
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.series_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare cfg record;
begin
  if coalesce(current_setting('app.formation_bypass', true), '') = 'on' then return NEW; end if;
  if auth.uid() is null or public.fm_is_admin() then return NEW; end if;   -- éditeur SQL / admin

  select * into cfg from public.formation_settings where id = 1;

  if TG_OP = 'INSERT' then
    NEW.moderation_status   := case when cfg.require_approval then 'pending' else 'approved' end;
    NEW.featured := false; NEW.rating_avg := 0; NEW.rating_count := 0; NEW.students_count := 0; NEW.sales_count := 0;
    NEW.total_earnings := 0; NEW.rejection_reason := null; NEW.commission_pct := null; NEW.bundle_discount_pct := null;
    NEW.creator_id := auth.uid();
    return NEW;
  end if;

  -- mise à jour par le formateur : les champs sensibles restent ceux d'avant
  NEW.creator_id := OLD.creator_id;
  NEW.featured := OLD.featured; NEW.rating_avg := OLD.rating_avg; NEW.rating_count := OLD.rating_count;
  NEW.students_count := OLD.students_count; NEW.sales_count := OLD.sales_count; NEW.total_earnings := OLD.total_earnings;
  NEW.commission_pct := OLD.commission_pct; NEW.bundle_discount_pct := OLD.bundle_discount_pct;
  NEW.moderation_status := OLD.moderation_status; NEW.rejection_reason := OLD.rejection_reason;

  -- republication après un refus : nouvelle demande de validation
  if OLD.moderation_status = 'rejected' and NEW.is_published and not OLD.is_published then
    NEW.moderation_status := case when cfg.require_approval then 'pending' else 'approved' end;
    NEW.rejection_reason := null;
  end if;
  -- validation automatique si l'admin a désactivé la validation préalable
  if NEW.is_published and NEW.moderation_status = 'pending' and not cfg.require_approval then
    NEW.moderation_status := 'approved';
  end if;
  return NEW;
end;
$$;
revoke all on function public.series_guard() from public, anon, authenticated;
drop trigger if exists series_guard on public.series;
create trigger series_guard before insert or update on public.series for each row execute function public.series_guard();

create or replace function public.episodes_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare cfg record;
begin
  if auth.uid() is null or public.fm_is_admin() then return NEW; end if;
  select * into cfg from public.formation_settings where id = 1;

  if NEW.episode_number <= cfg.free_lessons then
    NEW.is_free := true; NEW.price_in_coins := null;
  else
    NEW.is_free := false;
    if NEW.price_in_coins is null or NEW.price_in_coins < cfg.min_price or NEW.price_in_coins > cfg.max_price then
      raise exception 'Le prix d''une leçon doit être entre % et % jetons.', cfg.min_price, cfg.max_price;
    end if;
  end if;
  return NEW;
end;
$$;
revoke all on function public.episodes_guard() from public, anon, authenticated;
drop trigger if exists episodes_guard on public.episodes;
create trigger episodes_guard before insert or update of price_in_coins, is_free, episode_number on public.episodes
  for each row execute function public.episodes_guard();

-- Un formateur ne peut pas supprimer ce que des élèves ont déjà payé
create or replace function public.series_delete_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.fm_is_admin() then return OLD; end if;
  if coalesce(OLD.sales_count, 0) > 0 then
    raise exception 'Cette formation a déjà été vendue : dépublie-la au lieu de la supprimer.';
  end if;
  return OLD;
end;
$$;
revoke all on function public.series_delete_guard() from public, anon, authenticated;
drop trigger if exists series_delete_guard on public.series;
create trigger series_delete_guard before delete on public.series for each row execute function public.series_delete_guard();

create or replace function public.episodes_delete_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.fm_is_admin() then return OLD; end if;
  if exists (select 1 from public.episode_unlocks where episode_id = OLD.id) then
    raise exception 'Cette leçon a déjà été achetée : tu ne peux plus la supprimer.';
  end if;
  return OLD;
end;
$$;
revoke all on function public.episodes_delete_guard() from public, anon, authenticated;
drop trigger if exists episodes_delete_guard on public.episodes;
create trigger episodes_delete_guard before delete on public.episodes for each row execute function public.episodes_delete_guard();

-- ─────────────────────────────────────────────────────────────────────
-- 6) Notifications automatiques
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.series_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.is_published and not OLD.is_published and NEW.moderation_status = 'pending' then
    perform public.fm_notify_admins('📚 Formation à valider', '« ' || left(NEW.title, 80) || ' » attend ta validation.', '/dashboard/admin/formations');
  end if;
  if NEW.moderation_status is distinct from OLD.moderation_status then
    if NEW.moderation_status = 'approved' then
      insert into public.notifications (user_id, title, message, link)
      values (NEW.creator_id, '✅ Formation validée', '« ' || left(NEW.title, 80) || ' » est maintenant visible par tous. Bonne vente !', '/dashboard/studio/placeholder#' || NEW.id);
    elsif NEW.moderation_status = 'rejected' then
      insert into public.notifications (user_id, title, message, link)
      values (NEW.creator_id, '❌ Formation refusée', '« ' || left(NEW.title, 60) || ' » : ' || coalesce(nullif(NEW.rejection_reason, ''), 'contenu non conforme') || '. Corrige-la puis republie-la.', '/dashboard/studio/placeholder#' || NEW.id);
    elsif NEW.moderation_status = 'suspended' then
      insert into public.notifications (user_id, title, message, link)
      values (NEW.creator_id, '⛔ Formation suspendue', '« ' || left(NEW.title, 60) || ' » a été suspendue. Contacte le support.', '/dashboard/studio/placeholder#' || NEW.id);
    end if;
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.series_notify() from public, anon, authenticated;
drop trigger if exists series_notify on public.series;
create trigger series_notify after update on public.series for each row execute function public.series_notify();

create or replace function public.episodes_notify_students()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare s record; cfg record;
begin
  select * into s from public.series where id = NEW.series_id;
  select * into cfg from public.formation_settings where id = 1;
  if not found or not cfg.notify_students or not (s.is_published and s.moderation_status = 'approved') then return NEW; end if;

  insert into public.notifications (user_id, title, message, link)
  select u.uid, '🎓 Nouvelle leçon disponible',
         left('« ' || s.title || ' » : leçon ' || NEW.episode_number || ' — ' || NEW.title, 150),
         '/series?f=' || s.id
    from (
      select distinct x.user_id as uid
        from public.episode_unlocks x join public.episodes e on e.id = x.episode_id where e.series_id = s.id
      union
      select f.user_id from public.series_favorites f where f.series_id = s.id
    ) u
   where u.uid <> s.creator_id
   limit 5000;
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.episodes_notify_students() from public, anon, authenticated;
drop trigger if exists episodes_notify_students on public.episodes;
create trigger episodes_notify_students after insert on public.episodes for each row execute function public.episodes_notify_students();

-- ─────────────────────────────────────────────────────────────────────
-- 7) RPC publiques (utilisateurs connectés)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.get_formation_settings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'enabled', enabled, 'categories', to_jsonb(categories), 'free_lessons', free_lessons,
    'min_price', min_price, 'max_price', max_price, 'max_video_minutes', max_video_minutes,
    'reviews_enabled', reviews_enabled, 'certificates_enabled', certificates_enabled,
    'bundle_discount_pct', bundle_discount_pct, 'commission_pct', commission_pct,
    'require_approval', require_approval, 'title', title, 'subtitle', subtitle)
  from public.formation_settings where id = 1;
$$;

-- Liste des formations visibles, avec nombre de leçons, prix et note
create or replace function public.list_formations(
  p_search text default '', p_category text default '', p_level text default '', p_sort text default 'popular', p_limit integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_out jsonb;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v_out from (
    select s.id, s.title, s.description, s.cover_url, s.category, s.content_type, s.level, s.language,
           s.featured, s.rating_avg, s.rating_count, s.students_count, s.created_at,
           coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Formateur') as creator_name,
           (select count(*) from public.episodes e where e.series_id = s.id) as lessons,
           (select count(*) from public.episodes e where e.series_id = s.id and (e.is_free or coalesce(e.price_in_coins, 0) = 0)) as free_lessons,
           (select min(e.price_in_coins) from public.episodes e where e.series_id = s.id and not e.is_free and coalesce(e.price_in_coins, 0) > 0) as min_price
      from public.series s
      left join public.profiles p on p.id = s.creator_id
     where s.is_published and s.moderation_status = 'approved'
       and (coalesce(p_category, '') in ('', 'Tout') or s.category = p_category)
       and (coalesce(p_level, '') in ('', 'tous_niveaux') or s.level = p_level)
       and (coalesce(trim(p_search), '') = '' or s.title ilike '%' || trim(p_search) || '%' or s.description ilike '%' || trim(p_search) || '%')
     order by
       case when p_sort = 'popular' then s.students_count end desc nulls last,
       case when p_sort = 'rating'  then s.rating_avg end desc nulls last,
       case when p_sort = 'rating'  then s.rating_count end desc nulls last,
       case when p_sort = 'cheap'   then (select min(e.price_in_coins) from public.episodes e where e.series_id = s.id and not e.is_free and coalesce(e.price_in_coins, 0) > 0) end asc nulls last,
       s.featured desc, s.created_at desc
     limit greatest(1, least(coalesce(p_limit, 60), 200))
  ) t;
  return v_out;
end;
$$;

-- Fiche complète d'une formation (leçons, achats, avis, progression) en un seul appel
create or replace function public.get_formation_detail(p_series_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid(); s record; cfg record; v_owner boolean; v_admin boolean;
  v_lessons jsonb; v_unlocked jsonb; v_done jsonb; v_fav boolean; v_review jsonb; v_cert text;
  v_remaining_total integer; v_remaining_count integer; v_disc integer; v_creator text; v_students integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into s from public.series where id = p_series_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Formation introuvable'); end if;
  select * into cfg from public.formation_settings where id = 1;
  v_owner := s.creator_id = uid;
  v_admin := public.fm_is_admin();
  if not (v_owner or v_admin or (s.is_published and s.moderation_status = 'approved')) then
    return jsonb_build_object('success', false, 'error', 'Formation indisponible');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'episode_number', e.episode_number, 'title', e.title, 'summary', e.summary,
           'is_free', (e.is_free or coalesce(e.price_in_coins, 0) = 0), 'price_in_coins', coalesce(e.price_in_coins, 0),
           'duration_minutes', e.duration_minutes, 'has_resource', e.resource_url is not null and e.resource_url <> '')
           order by e.episode_number), '[]'::jsonb)
    into v_lessons from public.episodes e where e.series_id = s.id;

  select coalesce(jsonb_agg(u.episode_id), '[]'::jsonb) into v_unlocked
    from public.episode_unlocks u join public.episodes e on e.id = u.episode_id
   where u.user_id = uid and e.series_id = s.id;
  select coalesce(jsonb_agg(lp.episode_id), '[]'::jsonb) into v_done
    from public.lesson_progress lp where lp.user_id = uid and lp.series_id = s.id;
  select exists (select 1 from public.series_favorites f where f.user_id = uid and f.series_id = s.id) into v_fav;
  select to_jsonb(r) - 'user_id' - 'series_id' into v_review from public.course_reviews r where r.series_id = s.id and r.user_id = uid;
  select code into v_cert from public.course_certificates where series_id = s.id and user_id = uid;

  select coalesce(sum(e.price_in_coins), 0), count(*) into v_remaining_total, v_remaining_count
    from public.episodes e
   where e.series_id = s.id and not e.is_free and coalesce(e.price_in_coins, 0) > 0
     and not exists (select 1 from public.episode_unlocks u where u.user_id = uid and u.episode_id = e.id);
  v_disc := coalesce(s.bundle_discount_pct, cfg.bundle_discount_pct);
  select coalesce(nullif(split_part(coalesce(full_name, ''), ' ', 1), ''), 'Formateur') into v_creator from public.profiles where id = s.creator_id;

  return jsonb_build_object(
    'success', true,
    'formation', jsonb_build_object(
      'id', s.id, 'title', s.title, 'description', s.description, 'cover_url', s.cover_url, 'category', s.category,
      'content_type', s.content_type, 'level', s.level, 'language', s.language, 'objectives', s.objectives,
      'requirements', s.requirements, 'rating_avg', s.rating_avg, 'rating_count', s.rating_count,
      'students_count', s.students_count, 'creator_id', s.creator_id, 'creator_name', v_creator,
      'is_published', s.is_published, 'moderation_status', s.moderation_status, 'created_at', s.created_at),
    'lessons', v_lessons,
    'unlocked_ids', v_unlocked,
    'done_ids', v_done,
    'is_favorite', v_fav,
    'my_review', v_review,
    'certificate_code', v_cert,
    'is_owner', v_owner,
    'is_admin', v_admin,
    'reviews_enabled', cfg.reviews_enabled,
    'certificates_enabled', cfg.certificates_enabled,
    'bundle', jsonb_build_object('count', v_remaining_count, 'full_price', v_remaining_total, 'discount_pct', v_disc,
                                 'price', case when v_remaining_count > 0 then greatest(1, ceil(v_remaining_total * (100 - v_disc) / 100.0)::int) else 0 end)
  );
end;
$$;

-- Contenu d'une leçon : réservé à ceux qui y ont droit
create or replace function public.get_lesson_content(p_episode_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare e record; s record;
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if not public.fm_can_access(auth.uid(), p_episode_id) then
    return jsonb_build_object('success', false, 'error', 'Leçon verrouillée');
  end if;
  select * into e from public.episodes where id = p_episode_id;
  select content_type into s from public.series where id = e.series_id;
  return jsonb_build_object('success', true, 'content_type', s.content_type, 'content_media_url', e.content_media_url,
                            'content_text', e.content_text, 'resource_url', e.resource_url);
end;
$$;

-- Acheter une leçon
create or replace function public.buy_lesson(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid(); cfg record; e record; s record; b record;
  v_price integer; v_comm integer; v_net integer; v_new integer; v_first boolean;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.formation_settings where id = 1;
  if not cfg.enabled then return jsonb_build_object('success', false, 'error', 'Les formations sont indisponibles pour le moment.'); end if;

  select * into e from public.episodes where id = p_episode_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Leçon introuvable.'); end if;
  select * into s from public.series where id = e.series_id;
  if s.creator_id = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas acheter ta propre formation.'); end if;
  if not (s.is_published and s.moderation_status = 'approved') then return jsonb_build_object('success', false, 'error', 'Formation indisponible.'); end if;
  if e.is_free or coalesce(e.price_in_coins, 0) <= 0 then return jsonb_build_object('success', false, 'error', 'Cette leçon est gratuite.'); end if;

  select id, coins_balance into b from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable.'); end if;
  if exists (select 1 from public.episode_unlocks where user_id = uid and episode_id = e.id) then
    return jsonb_build_object('success', false, 'error', 'Leçon déjà débloquée.');
  end if;

  v_price := e.price_in_coins;
  if coalesce(b.coins_balance, 0) < v_price then return jsonb_build_object('success', false, 'error', 'Jetons insuffisants.'); end if;

  v_comm := floor(v_price * coalesce(s.commission_pct, cfg.commission_pct) / 100.0)::int;
  v_net  := v_price - v_comm;
  v_first := not exists (select 1 from public.episode_unlocks u join public.episodes x on x.id = u.episode_id where u.user_id = uid and x.series_id = s.id);

  begin perform set_config('app.ledger_reason', 'episode', true); exception when others then null; end;
  update public.profiles set coins_balance = coins_balance - v_price where id = uid returning coins_balance into v_new;

  if v_net > 0 then
    begin perform set_config('app.ledger_reason', 'vente_formation', true); exception when others then null; end;
    update public.profiles set coins_balance = coalesce(coins_balance, 0) + v_net where id = s.creator_id;
  end if;

  insert into public.episode_unlocks (user_id, episode_id) values (uid, e.id);

  perform set_config('app.formation_bypass', 'on', true);
  update public.series set total_earnings = coalesce(total_earnings, 0) + v_net, sales_count = sales_count + 1,
         students_count = students_count + case when v_first then 1 else 0 end where id = s.id;
  perform set_config('app.formation_bypass', 'off', true);

  insert into public.course_sales (series_id, episode_id, buyer_id, seller_id, kind, gross, commission, net)
  values (s.id, e.id, uid, s.creator_id, 'lesson', v_price, v_comm, v_net);

  insert into public.notifications (user_id, title, message, link)
  values (s.creator_id, '💰 Nouvelle vente', '+' || v_net || ' jetons : leçon ' || e.episode_number || ' de « ' || left(s.title, 60) || ' »', '/dashboard/studio');

  return jsonb_build_object('success', true, 'new_coins_balance', v_new, 'paid', v_price);
end;
$$;

-- Acheter toute la formation (leçons restantes) avec remise
create or replace function public.buy_course(p_series_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid(); cfg record; s record; b record;
  v_total integer; v_count integer; v_disc integer; v_price integer; v_comm integer; v_net integer; v_new integer; v_first boolean;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.formation_settings where id = 1;
  if not cfg.enabled then return jsonb_build_object('success', false, 'error', 'Les formations sont indisponibles pour le moment.'); end if;

  select * into s from public.series where id = p_series_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Formation introuvable.'); end if;
  if s.creator_id = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas acheter ta propre formation.'); end if;
  if not (s.is_published and s.moderation_status = 'approved') then return jsonb_build_object('success', false, 'error', 'Formation indisponible.'); end if;

  select id, coins_balance into b from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Profil introuvable.'); end if;

  select coalesce(sum(e.price_in_coins), 0), count(*) into v_total, v_count
    from public.episodes e
   where e.series_id = s.id and not e.is_free and coalesce(e.price_in_coins, 0) > 0
     and not exists (select 1 from public.episode_unlocks u where u.user_id = uid and u.episode_id = e.id);
  if v_count = 0 then return jsonb_build_object('success', false, 'error', 'Tu as déjà toutes les leçons.'); end if;

  v_disc  := coalesce(s.bundle_discount_pct, cfg.bundle_discount_pct);
  v_price := greatest(1, ceil(v_total * (100 - v_disc) / 100.0)::int);
  if coalesce(b.coins_balance, 0) < v_price then return jsonb_build_object('success', false, 'error', 'Jetons insuffisants.'); end if;

  v_comm := floor(v_price * coalesce(s.commission_pct, cfg.commission_pct) / 100.0)::int;
  v_net  := v_price - v_comm;
  v_first := not exists (select 1 from public.episode_unlocks u join public.episodes x on x.id = u.episode_id where u.user_id = uid and x.series_id = s.id);

  begin perform set_config('app.ledger_reason', 'episode', true); exception when others then null; end;
  update public.profiles set coins_balance = coins_balance - v_price where id = uid returning coins_balance into v_new;

  if v_net > 0 then
    begin perform set_config('app.ledger_reason', 'vente_formation', true); exception when others then null; end;
    update public.profiles set coins_balance = coalesce(coins_balance, 0) + v_net where id = s.creator_id;
  end if;

  insert into public.episode_unlocks (user_id, episode_id)
  select uid, e.id from public.episodes e
   where e.series_id = s.id and not e.is_free and coalesce(e.price_in_coins, 0) > 0
     and not exists (select 1 from public.episode_unlocks u where u.user_id = uid and u.episode_id = e.id);

  perform set_config('app.formation_bypass', 'on', true);
  update public.series set total_earnings = coalesce(total_earnings, 0) + v_net, sales_count = sales_count + 1,
         students_count = students_count + case when v_first then 1 else 0 end where id = s.id;
  perform set_config('app.formation_bypass', 'off', true);

  insert into public.course_sales (series_id, episode_id, buyer_id, seller_id, kind, gross, commission, net)
  values (s.id, null, uid, s.creator_id, 'bundle', v_price, v_comm, v_net);

  insert into public.notifications (user_id, title, message, link)
  values (s.creator_id, '💰 Formation complète vendue', '+' || v_net || ' jetons : « ' || left(s.title, 60) || ' » (' || v_count || ' leçons)', '/dashboard/studio');

  return jsonb_build_object('success', true, 'new_coins_balance', v_new, 'paid', v_price, 'lessons', v_count);
end;
$$;

-- Marquer une leçon comme terminée (+ certificat à 100 %)
create or replace function public.mark_lesson_done(p_episode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid(); e record; s record; cfg record; v_total integer; v_done integer; v_code text; v_name text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if not public.fm_can_access(uid, p_episode_id) then return jsonb_build_object('success', false, 'error', 'Leçon verrouillée'); end if;
  select * into e from public.episodes where id = p_episode_id;
  select * into s from public.series where id = e.series_id;
  select * into cfg from public.formation_settings where id = 1;

  insert into public.lesson_progress (user_id, episode_id, series_id) values (uid, e.id, e.series_id)
    on conflict (user_id, episode_id) do nothing;

  select count(*) into v_total from public.episodes where series_id = e.series_id;
  select count(*) into v_done  from public.lesson_progress where user_id = uid and series_id = e.series_id;

  if cfg.certificates_enabled and v_total > 0 and v_done >= v_total and s.creator_id <> uid then
    select code into v_code from public.course_certificates where series_id = s.id and user_id = uid;
    if v_code is null then
      select coalesce(nullif(trim(full_name), ''), 'Étudiant XAFEARN') into v_name from public.profiles where id = uid;
      v_code := upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 10));
      insert into public.course_certificates (code, series_id, user_id, user_name) values (v_code, s.id, uid, v_name);
      insert into public.notifications (user_id, title, message, link)
      values (uid, '🎓 Certificat obtenu !', 'Bravo, tu as terminé « ' || left(s.title, 80) || ' ». Ton certificat est prêt.', '/series?f=' || s.id);
    end if;
  end if;

  return jsonb_build_object('success', true, 'done', v_done, 'total', v_total, 'certificate_code', v_code);
end;
$$;

-- Avis
create or replace function public.submit_review(p_series_id uuid, p_rating integer, p_comment text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); cfg record; s record; v_new boolean;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into cfg from public.formation_settings where id = 1;
  if not cfg.reviews_enabled then return jsonb_build_object('success', false, 'error', 'Les avis sont désactivés.'); end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then return jsonb_build_object('success', false, 'error', 'Note de 1 à 5.'); end if;
  if length(coalesce(p_comment, '')) > 500 then return jsonb_build_object('success', false, 'error', 'Commentaire : 500 caractères maximum.'); end if;

  select * into s from public.series where id = p_series_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Formation introuvable.'); end if;
  if s.creator_id = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas noter ta propre formation.'); end if;
  if not exists (select 1 from public.episode_unlocks u join public.episodes e on e.id = u.episode_id where u.user_id = uid and e.series_id = s.id)
     and not exists (select 1 from public.lesson_progress lp where lp.user_id = uid and lp.series_id = s.id) then
    return jsonb_build_object('success', false, 'error', 'Suis au moins une leçon avant de donner ton avis.');
  end if;

  v_new := not exists (select 1 from public.course_reviews where series_id = s.id and user_id = uid);
  insert into public.course_reviews (series_id, user_id, rating, comment) values (s.id, uid, p_rating, nullif(trim(p_comment), ''))
    on conflict (series_id, user_id) do update set rating = excluded.rating, comment = excluded.comment;

  perform set_config('app.formation_bypass', 'on', true);
  update public.series set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.course_reviews where series_id = s.id and not hidden), 0),
    rating_count = (select count(*) from public.course_reviews where series_id = s.id and not hidden)
   where id = s.id;
  perform set_config('app.formation_bypass', 'off', true);

  if v_new then
    insert into public.notifications (user_id, title, message, link)
    values (s.creator_id, '⭐ Nouvel avis', p_rating || '/5 sur « ' || left(s.title, 60) || ' »', '/dashboard/studio/placeholder#' || s.id);
  end if;
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.get_course_reviews(p_series_id uuid, p_limit integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'rating', r.rating, 'comment', r.comment, 'created_at', r.created_at,
           'name', coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Étudiant'),
           'mine', r.user_id = auth.uid()) order by r.created_at desc), '[]'::jsonb)
    from (select * from public.course_reviews where series_id = p_series_id and (not hidden or user_id = auth.uid())
           order by created_at desc limit greatest(1, least(coalesce(p_limit, 30), 100))) r
    left join public.profiles p on p.id = r.user_id;
$$;

-- Mes formations suivies (progression)
create or replace function public.my_courses()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_out jsonb;
begin
  if uid is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.last_at desc nulls last), '[]'::jsonb) into v_out from (
    select s.id, s.title, s.cover_url, s.category, s.content_type,
           coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Formateur') as creator_name,
           (select count(*) from public.episodes e where e.series_id = s.id) as total,
           (select count(*) from public.lesson_progress lp where lp.user_id = uid and lp.series_id = s.id) as done,
           greatest((select max(lp.completed_at) from public.lesson_progress lp where lp.user_id = uid and lp.series_id = s.id),
                    (select max(c.created_at) from public.course_certificates c where c.user_id = uid and c.series_id = s.id)) as last_at,
           (select c.code from public.course_certificates c where c.user_id = uid and c.series_id = s.id) as certificate_code
      from public.series s left join public.profiles p on p.id = s.creator_id
     where s.is_published and s.moderation_status = 'approved'
       and (exists (select 1 from public.episode_unlocks u join public.episodes e on e.id = u.episode_id where u.user_id = uid and e.series_id = s.id)
            or exists (select 1 from public.lesson_progress lp where lp.user_id = uid and lp.series_id = s.id))
  ) t;
  return v_out;
end;
$$;

create or replace function public.get_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select jsonb_build_object('valid', true, 'name', c.user_name, 'formation', s.title, 'date', c.created_at, 'code', c.code)
                     from public.course_certificates c join public.series s on s.id = c.series_id
                    where c.code = upper(trim(p_code)) limit 1), jsonb_build_object('valid', false));
$$;

-- Tableau de bord du formateur
create or replace function public.creator_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_totals jsonb; v_list jsonb; v_recent jsonb;
begin
  if uid is null then return jsonb_build_object('success', false); end if;

  select jsonb_build_object(
           'net', coalesce(sum(net), 0), 'sales', count(*),
           'last30_net', coalesce(sum(net) filter (where created_at > now() - interval '30 days'), 0),
           'students', (select coalesce(sum(students_count), 0) from public.series where creator_id = uid),
           'views', (select coalesce(sum(e.views_count), 0) from public.episodes e join public.series s on s.id = e.series_id where s.creator_id = uid),
           'lessons', (select count(*) from public.episodes e join public.series s on s.id = e.series_id where s.creator_id = uid))
    into v_totals from public.course_sales where seller_id = uid;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'title', s.title, 'cover_url', s.cover_url, 'content_type', s.content_type, 'category', s.category,
           'is_published', s.is_published, 'moderation_status', s.moderation_status, 'rejection_reason', s.rejection_reason,
           'students_count', s.students_count, 'sales_count', s.sales_count, 'total_earnings', coalesce(s.total_earnings, 0),
           'rating_avg', s.rating_avg, 'rating_count', s.rating_count,
           'lessons', (select count(*) from public.episodes e where e.series_id = s.id)) order by s.created_at desc), '[]'::jsonb)
    into v_list from public.series s where s.creator_id = uid;

  select coalesce(jsonb_agg(jsonb_build_object('at', x.created_at, 'title', x.title, 'net', x.net, 'kind', x.kind) order by x.created_at desc), '[]'::jsonb)
    into v_recent from (
      select cs.created_at, s.title, cs.net, cs.kind from public.course_sales cs join public.series s on s.id = cs.series_id
       where cs.seller_id = uid order by cs.created_at desc limit 8) x;

  return jsonb_build_object('success', true, 'totals', v_totals, 'formations', v_list, 'recent', v_recent);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 8) RPC ADMIN — contrôle total
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.admin_get_formations()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_set jsonb; v_stats jsonb; v_list jsonb; v_sales jsonb;
begin
  perform public.control_assert_admin();
  select to_jsonb(c) into v_set from public.formation_settings c where id = 1;

  select jsonb_build_object(
    'formations', count(*), 'published', count(*) filter (where is_published and moderation_status = 'approved'),
    'pending', count(*) filter (where is_published and moderation_status = 'pending'),
    'suspended', count(*) filter (where moderation_status = 'suspended'),
    'creators', count(distinct creator_id), 'students', coalesce(sum(students_count), 0),
    'sales', coalesce(sum(sales_count), 0))
    into v_stats from public.series;
  v_stats := v_stats || (select jsonb_build_object('gross', coalesce(sum(gross), 0), 'commission', coalesce(sum(commission), 0), 'net', coalesce(sum(net), 0),
                                                   'commission_30d', coalesce(sum(commission) filter (where created_at > now() - interval '30 days'), 0))
                           from public.course_sales);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'title', s.title, 'cover_url', s.cover_url, 'category', s.category, 'content_type', s.content_type,
           'is_published', s.is_published, 'moderation_status', s.moderation_status, 'rejection_reason', s.rejection_reason,
           'featured', s.featured, 'students_count', s.students_count, 'sales_count', s.sales_count,
           'total_earnings', coalesce(s.total_earnings, 0), 'rating_avg', s.rating_avg, 'rating_count', s.rating_count,
           'commission_pct', s.commission_pct, 'bundle_discount_pct', s.bundle_discount_pct, 'created_at', s.created_at,
           'creator_id', s.creator_id, 'creator_name', coalesce(nullif(p.full_name, ''), 'Sans nom'),
           'lessons', (select count(*) from public.episodes e where e.series_id = s.id))
           order by (s.is_published and s.moderation_status = 'pending') desc, s.created_at desc), '[]'::jsonb)
    into v_list from (select * from public.series order by created_at desc limit 300) s
    left join public.profiles p on p.id = s.creator_id;

  select coalesce(jsonb_agg(jsonb_build_object('at', x.created_at, 'title', x.title, 'gross', x.gross, 'commission', x.commission, 'net', x.net, 'kind', x.kind) order by x.created_at desc), '[]'::jsonb)
    into v_sales from (select cs.*, s.title from public.course_sales cs join public.series s on s.id = cs.series_id order by cs.created_at desc limit 20) x;

  return jsonb_build_object('settings', v_set, 'stats', v_stats, 'formations', v_list, 'recent_sales', v_sales);
end;
$$;

create or replace function public.admin_save_formation_settings(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare cfg record; v_cats text[]; v_title text; v_sub text;
begin
  perform public.control_assert_admin();
  select * into cfg from public.formation_settings where id = 1;

  v_cats := coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(coalesce(p -> 'categories', to_jsonb(cfg.categories))) x where trim(x) <> ''), cfg.categories);
  if array_length(v_cats, 1) is null or array_length(v_cats, 1) > 40 then
    return jsonb_build_object('success', false, 'error', 'Catégories : entre 1 et 40.');
  end if;
  v_title := trim(coalesce(p ->> 'title', cfg.title));
  v_sub   := trim(coalesce(p ->> 'subtitle', cfg.subtitle));
  if length(v_title) < 1 or length(v_title) > 40 or length(v_sub) > 120 then
    return jsonb_build_object('success', false, 'error', 'Titre : 1-40 caractères, sous-titre : 120 maximum.');
  end if;

  begin
    update public.formation_settings set
      enabled = coalesce((p ->> 'enabled')::boolean, enabled),
      require_approval = coalesce((p ->> 'require_approval')::boolean, require_approval),
      commission_pct = coalesce((p ->> 'commission_pct')::int, commission_pct),
      bundle_discount_pct = coalesce((p ->> 'bundle_discount_pct')::int, bundle_discount_pct),
      free_lessons = coalesce((p ->> 'free_lessons')::int, free_lessons),
      min_price = coalesce((p ->> 'min_price')::int, min_price),
      max_price = coalesce((p ->> 'max_price')::int, max_price),
      max_video_minutes = coalesce((p ->> 'max_video_minutes')::int, max_video_minutes),
      reviews_enabled = coalesce((p ->> 'reviews_enabled')::boolean, reviews_enabled),
      certificates_enabled = coalesce((p ->> 'certificates_enabled')::boolean, certificates_enabled),
      notify_students = coalesce((p ->> 'notify_students')::boolean, notify_students),
      categories = v_cats, title = v_title, subtitle = v_sub, updated_at = now()
    where id = 1;
  exception when others then
    return jsonb_build_object('success', false, 'error', 'Valeurs invalides : ' || sqlerrm);
  end;
  if (select min_price > max_price from public.formation_settings where id = 1) then
    update public.formation_settings set min_price = cfg.min_price, max_price = cfg.max_price where id = 1;
    return jsonb_build_object('success', false, 'error', 'Le prix minimum doit être inférieur au prix maximum.');
  end if;

  perform public.control_log('formations_reglages', null, jsonb_build_object('commission', (select commission_pct from public.formation_settings where id = 1)));
  return jsonb_build_object('success', true);
end;
$$;

-- Actions sur une formation : approve, reject, suspend, restore, feature, unfeature, delete, terms, approve_all
create or replace function public.admin_formation_action(
  p_series_id uuid, p_action text, p_reason text default null, p_commission integer default null,
  p_bundle integer default null, p_clear boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare s record; n integer := 0;
begin
  perform public.control_assert_admin();

  if p_action = 'approve_all' then
    update public.series set moderation_status = 'approved', rejection_reason = null where is_published and moderation_status = 'pending';
    get diagnostics n = row_count;
    perform public.control_log('formations_approve_all', null, jsonb_build_object('count', n));
    return jsonb_build_object('success', true, 'count', n);
  end if;

  select * into s from public.series where id = p_series_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Formation introuvable.'); end if;

  if p_action = 'approve' then
    update public.series set moderation_status = 'approved', rejection_reason = null where id = s.id;
  elsif p_action = 'reject' then
    update public.series set moderation_status = 'rejected', rejection_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 200) where id = s.id;
  elsif p_action = 'suspend' then
    update public.series set moderation_status = 'suspended', rejection_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 200) where id = s.id;
  elsif p_action = 'restore' then
    update public.series set moderation_status = 'approved', rejection_reason = null where id = s.id;
  elsif p_action = 'feature' then
    update public.series set featured = true where id = s.id;
  elsif p_action = 'unfeature' then
    update public.series set featured = false where id = s.id;
  elsif p_action = 'terms' then
    if (p_commission is not null and (p_commission < 0 or p_commission > 90)) or (p_bundle is not null and (p_bundle < 0 or p_bundle > 90)) then
      return jsonb_build_object('success', false, 'error', 'Pourcentage de 0 à 90.');
    end if;
    update public.series set
      commission_pct = case when p_clear then null else coalesce(p_commission, commission_pct) end,
      bundle_discount_pct = case when p_clear then null else coalesce(p_bundle, bundle_discount_pct) end
     where id = s.id;
  elsif p_action = 'delete' then
    delete from public.course_certificates where series_id = s.id;
    delete from public.lesson_progress where series_id = s.id;
    delete from public.course_reviews where series_id = s.id;
    delete from public.series_favorites where series_id = s.id;
    delete from public.episode_unlocks where episode_id in (select id from public.episodes where series_id = s.id);
    delete from public.episodes where series_id = s.id;
    delete from public.series where id = s.id;
  else
    return jsonb_build_object('success', false, 'error', 'Action inconnue.');
  end if;

  perform public.control_log('formation_' || p_action, null, jsonb_build_object('formation', left(s.title, 60), 'raison', left(coalesce(p_reason, ''), 100)));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.admin_list_reviews(p_limit integer default 40)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'rating', r.rating, 'comment', r.comment, 'hidden', r.hidden,
                    'created_at', r.created_at, 'formation', s.title, 'author', coalesce(nullif(p.full_name, ''), 'Sans nom')) order by r.created_at desc)
                   from (select * from public.course_reviews order by created_at desc limit greatest(1, least(coalesce(p_limit, 40), 200))) r
                   join public.series s on s.id = r.series_id left join public.profiles p on p.id = r.user_id), '[]'::jsonb);
end;
$$;

create or replace function public.admin_hide_review(p_review_id uuid, p_hidden boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  perform public.control_assert_admin();
  update public.course_reviews set hidden = p_hidden where id = p_review_id returning * into r;
  if not found then return jsonb_build_object('success', false, 'error', 'Avis introuvable.'); end if;
  perform set_config('app.formation_bypass', 'on', true);
  update public.series set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.course_reviews where series_id = r.series_id and not hidden), 0),
    rating_count = (select count(*) from public.course_reviews where series_id = r.series_id and not hidden)
   where id = r.series_id;
  perform set_config('app.formation_bypass', 'off', true);
  perform public.control_log('formation_avis', null, jsonb_build_object('masque', p_hidden));
  return jsonb_build_object('success', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 9) Droits
-- ─────────────────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'get_formation_settings()', 'list_formations(text,text,text,text,integer)', 'get_formation_detail(uuid)',
    'get_lesson_content(uuid)', 'buy_lesson(uuid)', 'buy_course(uuid)', 'mark_lesson_done(uuid)',
    'submit_review(uuid,integer,text)', 'get_course_reviews(uuid,integer)', 'my_courses()', 'get_certificate(text)', 'creator_dashboard()',
    'admin_get_formations()', 'admin_save_formation_settings(jsonb)',
    'admin_formation_action(uuid,text,text,integer,integer,boolean)', 'admin_list_reviews(integer)', 'admin_hide_review(uuid,boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
