-- =====================================================================
-- XAFEARN — FIL VERTICAL : likes gratuits, cadeaux en jetons, pagination robuste
-- À lancer APRÈS 42 (et après le SQL 33 qui contient send_coins enveloppé). Rejouable.
-- Principes : un like est gratuit et idempotent ; un cadeau = 1 jeton déduit immédiatement,
-- limité en fréquence ; le fil se charge par curseur (pas de pagination par numéro de page).
-- =====================================================================

alter table public.posts add column if not exists likes_count integer not null default 0;
create index if not exists posts_feed_idx on public.posts (created_at desc, id desc);

create table if not exists public.post_likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes (user_id);
alter table public.post_likes enable row level security;
drop policy if exists "post_likes_select" on public.post_likes;
create policy "post_likes_select" on public.post_likes for select to authenticated using (true);
revoke insert, update, delete on public.post_likes from authenticated, anon;

-- Compteur de likes tenu à jour par le serveur (pas de comptage à chaque affichage)
create or replace function public.post_likes_counter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    update public.posts set likes_count = likes_count + 1 where id = NEW.post_id;
  elsif TG_OP = 'DELETE' then
    update public.posts set likes_count = greatest(likes_count - 1, 0) where id = OLD.post_id;
  end if;
  return null;
end;
$$;
revoke all on function public.post_likes_counter() from public, anon, authenticated;
drop trigger if exists post_likes_counter on public.post_likes;
create trigger post_likes_counter after insert or delete on public.post_likes
  for each row execute function public.post_likes_counter();

-- Like / unlike : idempotent (taper deux fois ne change rien d'étrange)
create or replace function public.toggle_like(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); n integer; v_count integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if not exists (select 1 from public.posts where id = p_post) then
    return jsonb_build_object('success', false, 'error', 'Publication introuvable.'); end if;

  insert into public.post_likes (post_id, user_id) values (p_post, uid) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    delete from public.post_likes where post_id = p_post and user_id = uid;
  end if;
  select likes_count into v_count from public.posts where id = p_post;
  return jsonb_build_object('success', true, 'liked', n = 1, 'likes_count', v_count);
end;
$$;

-- Journal des cadeaux (sert à limiter la fréquence)
create table if not exists public.post_gift_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  post_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists post_gift_events_user_idx on public.post_gift_events (user_id, created_at desc);
alter table public.post_gift_events enable row level security;
revoke all on public.post_gift_events from authenticated, anon;

-- Cadeau d'un jeton : déduit tout de suite (send_coins), limité à 30 par minute
create or replace function public.gift_post(p_post uuid, p_amount integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_receiver uuid; v_recent integer; v_amount integer := greatest(1, least(coalesce(p_amount, 1), 10));
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select user_id into v_receiver from public.posts where id = p_post;
  if v_receiver is null then return jsonb_build_object('success', false, 'error', 'Publication introuvable.'); end if;
  if v_receiver = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas t''offrir un cadeau à toi-même.'); end if;

  select count(*) into v_recent from public.post_gift_events where user_id = uid and created_at > now() - interval '1 minute';
  if v_recent >= 30 then return jsonb_build_object('success', false, 'error', 'Doucement : trop de cadeaux en peu de temps.'); end if;

  begin
    perform public.send_coins(uid, v_receiver, p_post, v_amount);
  exception when others then
    return jsonb_build_object('success', false, 'error', sqlerrm);
  end;

  insert into public.post_gift_events (user_id, post_id) values (uid, p_post);
  return jsonb_build_object('success', true, 'sent', v_amount);
end;
$$;

-- Fil : page suivante par curseur (date + identifiant), sans doublon ni trou
create or replace function public.feed_page(p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_limit integer := greatest(1, least(coalesce(p_limit, 10), 20)); v_items jsonb;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_items from (
    select p.id, p.user_id, p.content_type, p.text_content, p.image_url, p.category, p.created_at,
           p.likes_count, p.comments_count, p.total_coins_received,
           coalesce(nullif(pr.full_name, ''), 'Membre') as author,
           exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = uid) as liked
      from public.posts p
      left join public.profiles pr on pr.id = p.user_id
     where (p_before is null or (p.created_at, p.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     order by p.created_at desc, p.id desc
     limit v_limit
  ) x;
  return jsonb_build_object('success', true, 'items', v_items);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['toggle_like(uuid)', 'gift_post(uuid,integer)', 'feed_page(timestamptz,uuid,integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
