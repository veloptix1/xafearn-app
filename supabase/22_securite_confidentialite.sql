-- =====================================================================
-- XAFEARN — SÉCURITÉ & CONFIDENTIALITÉ (alertes réelles, appareils, blocages, vie privée)
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable. À lancer après 20 et 21.
-- =====================================================================

-- 1) Réglages sur le profil (ajoutés s'ils n'existent pas)
alter table public.profiles
  add column if not exists security_login_alerts boolean not null default true,
  add column if not exists security_new_device boolean not null default true,
  add column if not exists security_payment_alerts boolean not null default true,
  add column if not exists privacy_profile_public boolean not null default true,
  add column if not exists privacy_show_followers boolean not null default true,
  add column if not exists privacy_dm text not null default 'everyone';
do $$ begin
  alter table public.profiles add constraint profiles_privacy_dm_chk check (privacy_dm in ('everyone', 'followers', 'nobody'));
exception when duplicate_object then null; end $$;

-- 2) SÉCURITÉ : un utilisateur ne peut pas se donner le rôle admin ni le statut admin
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_admin is distinct from old.is_admin then
      raise exception 'Modification du rôle interdite.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.profiles_guard() from public, anon, authenticated;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- 3) Appareils et connexions
create table if not exists public.user_devices (
  user_id    uuid not null,
  device_key text not null,
  label      text not null default 'Appareil',
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (user_id, device_key)
);
alter table public.user_devices enable row level security;
drop policy if exists "devices_select_own" on public.user_devices;
create policy "devices_select_own" on public.user_devices for select to authenticated using (user_id = auth.uid());

create table if not exists public.login_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  device_key text not null,
  label      text not null default 'Appareil',
  is_new_device boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists login_events_user_idx on public.login_events (user_id, created_at desc);
alter table public.login_events enable row level security;
drop policy if exists "logins_select_own" on public.login_events;
create policy "logins_select_own" on public.login_events for select to authenticated using (user_id = auth.uid());

-- Appelée par l'app juste après une connexion réussie
create or replace function public.record_login(p_device_key text, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_new boolean; v_prefs record; v_label text; v_when text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_device_key is null or length(p_device_key) < 8 or length(p_device_key) > 80 then
    return jsonb_build_object('success', false, 'error', 'Appareil invalide');
  end if;
  v_label := left(coalesce(nullif(trim(p_label), ''), 'Appareil inconnu'), 120);
  v_when  := to_char(now() at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC';

  select not exists (select 1 from public.user_devices where user_id = uid and device_key = p_device_key) into v_new;
  insert into public.user_devices (user_id, device_key, label) values (uid, p_device_key, v_label)
    on conflict (user_id, device_key) do update set last_seen = now(), label = excluded.label;
  insert into public.login_events (user_id, device_key, label, is_new_device) values (uid, p_device_key, v_label, v_new);

  select security_login_alerts, security_new_device into v_prefs from public.profiles where id = uid;
  if v_new and coalesce(v_prefs.security_new_device, true) then
    insert into public.notifications (user_id, title, message, link)
    values (uid, '🔐 Nouvel appareil connecté',
            'Connexion le ' || v_when || ' depuis : ' || v_label || '. Si ce n''est pas toi, change ton mot de passe tout de suite.',
            '/dashboard/profil/securite');
  elsif not v_new and coalesce(v_prefs.security_login_alerts, true) then
    insert into public.notifications (user_id, title, message, link)
    values (uid, '🔐 Connexion à ton compte', 'Connexion le ' || v_when || ' depuis : ' || v_label || '.', '/dashboard/profil/securite');
  end if;

  return jsonb_build_object('success', true, 'new_device', v_new);
end;
$$;

-- Activité récente : appareils et connexions de la personne connectée
create or replace function public.get_security_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  return jsonb_build_object('success', true,
    'devices', coalesce((select jsonb_agg(jsonb_build_object('device_key', d.device_key, 'label', d.label, 'last_seen', d.last_seen, 'first_seen', d.first_seen) order by d.last_seen desc)
                           from (select * from public.user_devices where user_id = uid order by last_seen desc limit 10) d), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('label', e.label, 'created_at', e.created_at, 'is_new_device', e.is_new_device) order by e.created_at desc)
                          from (select * from public.login_events where user_id = uid order by created_at desc limit 20) e), '[]'::jsonb));
end;
$$;

-- 4) Alerte quand une demande de retrait est créée (si l'option est active)
create or replace function public.notify_withdrawal_requested()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := nullif(to_jsonb(NEW) ->> 'user_id', '')::uuid; v_on boolean;
begin
  if v_uid is null then return NEW; end if;
  select coalesce(security_payment_alerts, true) into v_on from public.profiles where id = v_uid;
  if v_on then
    insert into public.notifications (user_id, title, message, link)
    values (v_uid, '💸 Demande de retrait reçue', 'Nous avons bien reçu ta demande de retrait. Si ce n''est pas toi, change ton mot de passe.', '/dashboard/historique');
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.notify_withdrawal_requested() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['withdrawals', 'coin_withdrawals'] loop
    begin
      execute format('drop trigger if exists notify_withdrawal_requested on public.%I', t);
      execute format('create trigger notify_withdrawal_requested after insert on public.%I for each row execute function public.notify_withdrawal_requested()', t);
    exception when others then
      raise notice 'Alerte retrait ignorée pour % : %', t, sqlerrm;
    end;
  end loop;
end $$;

-- 5) CONFIDENTIALITÉ : le profil public respecte les réglages de la personne
create or replace function public.get_public_profile(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb; v_me uuid := auth.uid(); v_blocked boolean := false; v_follows_me boolean := false;
  v_public boolean; v_show_followers boolean; v_is_me boolean;
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select to_jsonb(p) into v from public.profiles p where p.id = p_id;
  if v is null then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;
  v_is_me := v_me = p_id;
  v_public := coalesce((v ->> 'privacy_profile_public')::boolean, true);
  v_show_followers := coalesce((v ->> 'privacy_show_followers')::boolean, true);

  if not v_is_me then
    select exists (select 1 from public.user_blocks b
                    where (b.blocker_id = v_me and b.blocked_id = p_id) or (b.blocker_id = p_id and b.blocked_id = v_me))
      into v_blocked;
    select exists (select 1 from public.follows where follower_id = v_me and following_id = p_id) into v_follows_me;
  end if;

  -- profil privé : seulement le nom, et les abonnés/abonnements
  if not v_is_me and not v_public and not v_follows_me then
    return jsonb_build_object('success', true, 'is_me', false, 'blocked', v_blocked, 'restricted', true,
      'profile', jsonb_build_object('id', p_id, 'full_name', coalesce(v ->> 'full_name', 'Utilisateur')),
      'stats', jsonb_build_object('followers', null, 'following', null, 'posts', null));
  end if;

  return jsonb_build_object(
    'success', true, 'is_me', v_is_me, 'blocked', v_blocked, 'restricted', false,
    'profile', jsonb_build_object(
      'id', p_id,
      'full_name', coalesce(v ->> 'full_name', 'Utilisateur'),
      'city', v ->> 'city',
      'level', v ->> 'level',
      'bio', left(v ->> 'bio', 300),
      'avatar_url', v ->> 'avatar_url'),
    'stats', jsonb_build_object(
      'followers', case when v_show_followers or v_is_me then (select count(*) from public.follows where following_id = p_id) end,
      'following', (select count(*) from public.follows where follower_id = p_id),
      'posts', (select count(*) from public.posts where user_id = p_id)));
end;
$$;

-- 6) MESSAGES : le réglage « qui peut m'écrire » est respecté
create or replace function public.start_conversation(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_me uuid := auth.uid(); v_conv uuid; v_blocked boolean; v_dm text;
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_user_id = v_me then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas t''écrire à toi-même.'); end if;
  select privacy_dm into v_dm from public.profiles where id = p_user_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Utilisateur introuvable.'); end if;

  select exists (select 1 from public.user_blocks b
                  where (b.blocker_id = v_me and b.blocked_id = p_user_id) or (b.blocker_id = p_user_id and b.blocked_id = v_me))
    into v_blocked;
  if v_blocked then return jsonb_build_object('success', false, 'error', 'Conversation impossible avec cet utilisateur.'); end if;

  -- v_dm = réglage de la personne contactée
  if v_dm = 'nobody' then
    return jsonb_build_object('success', false, 'error', 'Cette personne n''accepte pas de messages.');
  end if;
  if v_dm = 'followers' and not exists (select 1 from public.follows where follower_id = v_me and following_id = p_user_id) then
    return jsonb_build_object('success', false, 'error', 'Cette personne n''accepte que les messages de ses abonnés.');
  end if;

  select id into v_conv from public.conversations
   where (user1_id = v_me and user2_id = p_user_id) or (user1_id = p_user_id and user2_id = v_me) limit 1;
  if v_conv is null then
    insert into public.conversations (user1_id, user2_id) values (v_me, p_user_id) returning id into v_conv;
  end if;
  return jsonb_build_object('success', true, 'conversation_id', v_conv);
end;
$$;

-- 7) Liste des comptes bloqués (pour les débloquer)
create or replace function public.list_my_blocks()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked_id, 'full_name', coalesce(p.full_name, 'Utilisateur')) order by b.created_at desc), '[]'::jsonb)
    from public.user_blocks b left join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid();
$$;

-- 8) Droits
do $$
declare f text;
begin
  foreach f in array array['record_login(text,text)', 'get_security_activity()', 'get_public_profile(uuid)', 'start_conversation(uuid)', 'list_my_blocks()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
