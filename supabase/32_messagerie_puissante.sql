-- =====================================================================
-- XAFEARN — MESSAGERIE COMPLÈTE (1-à-1 et groupes)
-- À lancer APRÈS 20, 21 et 22. Rejouable : n'ajoute que ce qui manque, ne supprime aucun message.
-- Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- ── 1) Colonnes utilisées par l'interface (ajoutées seulement si absentes)
alter table public.conversations
  add column if not exists is_group boolean not null default false,
  add column if not exists group_name text,
  add column if not exists group_avatar_url text,
  add column if not exists last_message text,
  add column if not exists last_message_at timestamptz,
  add column if not exists last_message_sender_id uuid;

alter table public.conversation_participants
  add column if not exists is_admin boolean not null default false,
  add column if not exists pinned boolean not null default false,
  add column if not exists muted boolean not null default false,
  add column if not exists joined_at timestamptz not null default now();

alter table public.messages
  add column if not exists message_type text not null default 'text',
  add column if not exists media_url text,
  add column if not exists reply_to_id uuid,
  add column if not exists reactions jsonb not null default '{}'::jsonb,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists created_at timestamptz not null default now();

do $$ begin
  alter table public.messages add constraint messages_type_chk check (message_type in ('text', 'image', 'audio', 'file'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.messages add constraint messages_content_len_chk check (char_length(coalesce(content, '')) <= 2000);
exception when duplicate_object then null; end $$;
alter table public.messages drop constraint if exists messages_media_https_chk;
do $$ begin
  alter table public.messages add constraint messages_media_path_chk check (media_url is null or media_url ~* '^https://' or media_url ~ '^[0-9a-f-]{36}/');
exception when duplicate_object then null; end $$;

-- Sécurité par ligne : toujours activée sur les tables de messagerie
alter table public.messages enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;

alter table public.messages add column if not exists expires_at timestamptz;
alter table public.conversations add column if not exists disappear_seconds integer;
create index if not exists messages_expires_idx on public.messages (expires_at) where expires_at is not null;

create index if not exists messages_conv_idx on public.messages (conversation_id, created_at desc);
create index if not exists messages_reply_idx on public.messages (reply_to_id);

-- Lus / non lus : une ligne par personne et par conversation
create table if not exists public.conversation_reads (
  conversation_id uuid not null,
  user_id         uuid not null,
  read_at         timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.conversation_reads enable row level security;
drop policy if exists "reads_select_own" on public.conversation_reads;
create policy "reads_select_own" on public.conversation_reads for select to authenticated using (user_id = auth.uid());

-- ── 2) Règles de base : membre, bloqué, anti-spam
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks x
                  where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a));
$$;

-- Un message ne peut être envoyé que par un membre, en son nom, et sans blocage entre les deux personnes (1-à-1)
create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record; other uuid; v_recent integer;
begin
  if auth.uid() is not null and new.sender_id <> auth.uid() then
    raise exception 'Envoi au nom d''un autre utilisateur interdit.';
  end if;
  select * into c from public.conversations where id = new.conversation_id;
  if not found then raise exception 'Conversation introuvable.'; end if;

  if not c.is_group then
    other := case when c.user1_id = new.sender_id then c.user2_id else c.user1_id end;
    if other is not null and public.is_blocked_between(new.sender_id, other) then
      raise exception 'Message impossible : cette conversation est bloquée.';
    end if;
  end if;

  -- anti-spam : 40 messages par minute maximum
  select count(*) into v_recent from public.messages
   where sender_id = new.sender_id and created_at > now() - interval '1 minute';
  if v_recent >= 40 then raise exception 'Tu envoies trop de messages. Patiente une minute.'; end if;

  if new.message_type = 'text' and coalesce(trim(new.content), '') = '' then
    raise exception 'Le message est vide.';
  end if;
  if new.message_type <> 'text' and new.media_url is null then
    raise exception 'Le fichier joint est manquant.';
  end if;
  new.created_at := now();
  if c.disappear_seconds is not null then
    new.expires_at := now() + make_interval(secs => c.disappear_seconds);
  end if;
  return new;
end;
$$;
revoke all on function public.messages_before_insert() from public, anon, authenticated;
drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert before insert on public.messages for each row execute function public.messages_before_insert();

-- Lecture : un message expiré n'est plus visible, même avant son nettoyage
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id) and (expires_at is null or expires_at > now()));

-- Politique d'envoi : membre uniquement (la règle de 21 est reprise, avec sécurité en plus)
drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

-- ── 3) Après un envoi : aperçu de conversation + notifications sans spam (1 par conversation / 2 min, sauf si en sourdine)
create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record; r record; v_preview text; v_name text;
begin
  select * into c from public.conversations where id = new.conversation_id;
  v_preview := case when new.message_type = 'text' then left(new.content, 80)
                    when new.message_type = 'image' then '📷 Photo'
                    when new.message_type = 'audio' then '🎤 Message vocal'
                    else '📎 Fichier' end;
  update public.conversations set last_message = v_preview, last_message_at = now(), last_message_sender_id = new.sender_id
   where id = new.conversation_id;

  select coalesce(nullif(full_name, ''), 'Quelqu''un') into v_name from public.profiles where id = new.sender_id;
  for r in
    select cp.user_id from public.conversation_participants cp
     where cp.conversation_id = new.conversation_id and cp.user_id <> new.sender_id and not cp.muted
       and not public.is_blocked_between(cp.user_id, new.sender_id)
  loop
    if not exists (select 1 from public.notifications n
                    where n.user_id = r.user_id and n.link = '/dashboard/messages/' || new.conversation_id
                      and n.created_at > now() - interval '2 minutes') then
      insert into public.notifications (user_id, title, message, link)
      values (r.user_id, '💬 ' || v_name, v_preview, '/dashboard/messages/' || new.conversation_id);
    end if;
  end loop;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.messages_after_insert() from public, anon, authenticated;
drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages for each row execute function public.messages_after_insert();

-- Le texte d'un message ne change jamais ; seules la modification (15 min), la suppression et les réactions passent par les fonctions
create or replace function public.messages_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if coalesce(current_setting('app.msg_edit', true), '') = 'on' or coalesce(current_setting('app.msg_delete', true), '') = 'on' then
    return new;
  end if;
  if new.content is distinct from old.content
     or new.sender_id is distinct from old.sender_id
     or new.conversation_id is distinct from old.conversation_id
     or new.media_url is distinct from old.media_url then
    raise exception 'Un message envoyé ne peut pas être modifié.';
  end if;
  return new;
end;
$$;
revoke all on function public.messages_guard() from public, anon, authenticated;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before update on public.messages for each row execute function public.messages_guard();

-- ── 4) Actions de l'utilisateur (fonctions sécurisées)
-- Modifier son message (15 minutes)
create or replace function public.edit_message(p_id uuid, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m record; v text := trim(coalesce(p_content, ''));
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into m from public.messages where id = p_id;
  if not found or m.sender_id <> uid then return jsonb_build_object('success', false, 'error', 'Message introuvable.'); end if;
  if m.message_type <> 'text' or m.deleted_at is not null then return jsonb_build_object('success', false, 'error', 'Ce message ne peut pas être modifié.'); end if;
  if m.created_at < now() - interval '15 minutes' then return jsonb_build_object('success', false, 'error', 'Modification possible pendant 15 minutes seulement.'); end if;
  if v = '' or char_length(v) > 2000 then return jsonb_build_object('success', false, 'error', 'Texte invalide (1 à 2000 caractères).'); end if;
  perform set_config('app.msg_edit', 'on', true);
  update public.messages set content = v, edited_at = now() where id = p_id;
  perform set_config('app.msg_edit', 'off', true);
  return jsonb_build_object('success', true);
end;
$$;

-- Supprimer son message : le contenu est effacé, la ligne reste pour garder l'ordre des échanges
create or replace function public.delete_message(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into m from public.messages where id = p_id;
  if not found or m.sender_id <> uid then return jsonb_build_object('success', false, 'error', 'Message introuvable.'); end if;
  perform set_config('app.msg_delete', 'on', true);
  update public.messages set content = null, media_url = null, deleted_at = now(), reactions = '{}'::jsonb where id = p_id;
  perform set_config('app.msg_delete', 'off', true);
  return jsonb_build_object('success', true);
end;
$$;

-- Réagir à un message : une réaction par personne et par emoji
create or replace function public.react_message(p_id uuid, p_emoji text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m record; r jsonb; users jsonb; key text := left(coalesce(p_emoji, ''), 8);
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if key = '' then return jsonb_build_object('success', false, 'error', 'Emoji invalide.'); end if;
  select * into m from public.messages where id = p_id;
  if not found or not public.is_conversation_member(m.conversation_id) then return jsonb_build_object('success', false, 'error', 'Message introuvable.'); end if;
  r := coalesce(m.reactions, '{}'::jsonb);
  users := coalesce(r -> key, '[]'::jsonb);
  if users ? uid::text then
    users := (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(users) x where x <> to_jsonb(uid::text));
  else
    users := users || jsonb_build_array(uid::text);
  end if;
  if jsonb_array_length(users) = 0 then r := r - key; else r := jsonb_set(r, array[key], users, true); end if;
  perform set_config('app.msg_edit', 'on', true);
  update public.messages set reactions = r where id = p_id;
  perform set_config('app.msg_edit', 'off', true);
  return jsonb_build_object('success', true, 'reactions', r);
end;
$$;

-- Marquer une conversation comme lue
create or replace function public.mark_conversation_read(p_conv uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_conversation_member(p_conv) then return jsonb_build_object('success', false); end if;
  insert into public.conversation_reads (conversation_id, user_id, read_at) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set read_at = excluded.read_at;
  return jsonb_build_object('success', true);
end;
$$;

-- Nombre de messages non lus par conversation
create or replace function public.my_unread_counts()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(x.conversation_id, x.n), '{}'::jsonb) from (
    select cp.conversation_id, count(m.id) as n
      from public.conversation_participants cp
      left join public.conversation_reads r on r.conversation_id = cp.conversation_id and r.user_id = cp.user_id
      join public.messages m on m.conversation_id = cp.conversation_id
                           and m.sender_id <> cp.user_id and m.deleted_at is null
                           and m.created_at > coalesce(r.read_at, 'epoch'::timestamptz)
     where cp.user_id = auth.uid()
     group by cp.conversation_id) x;
$$;

-- Épingler et mettre en sourdine (par personne, sans effet sur les autres)
create or replace function public.set_conversation_prefs(p_conv uuid, p_pinned boolean, p_muted boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  update public.conversation_participants set pinned = coalesce(p_pinned, pinned), muted = coalesce(p_muted, muted)
   where conversation_id = p_conv and user_id = auth.uid();
  if not found then return jsonb_build_object('success', false, 'error', 'Conversation introuvable.'); end if;
  return jsonb_build_object('success', true);
end;
$$;

-- Créer un groupe : le créateur est administrateur
create or replace function public.create_group_conversation(p_name text, p_members uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_conv uuid; v_name text := trim(coalesce(p_name, '')); mid uuid; v_count integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 then return jsonb_build_object('success', false, 'error', 'Nom du groupe : 2 à 60 caractères.'); end if;
  v_count := coalesce(array_length(p_members, 1), 0);
  if v_count < 1 or v_count > 49 then return jsonb_build_object('success', false, 'error', 'Un groupe contient entre 2 et 50 personnes.'); end if;

  insert into public.conversations (user1_id, user2_id, is_group, group_name) values (uid, null, true, v_name) returning id into v_conv;
  insert into public.conversation_participants (conversation_id, user_id, is_admin) values (v_conv, uid, true);
  foreach mid in array p_members loop
    if mid <> uid and exists (select 1 from public.profiles where id = mid) and not public.is_blocked_between(uid, mid) then
      insert into public.conversation_participants (conversation_id, user_id) values (v_conv, mid) on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('success', true, 'conversation_id', v_conv);
end;
$$;

-- Recherche dans mes messages
create or replace function public.search_my_messages(p_query text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select m.id, m.conversation_id, left(m.content, 160) as content, m.created_at
      from public.messages m
     where m.deleted_at is null and m.message_type = 'text'
       and char_length(trim(coalesce(p_query, ''))) >= 2
       and m.content ilike '%' || trim(p_query) || '%'
       and public.is_conversation_member(m.conversation_id)
     order by m.created_at desc limit 50) x;
$$;

-- ── 5) Temps réel : les changements de messages et de conversations sont diffusés
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'conversations') then
    alter publication supabase_realtime add table public.conversations;
  end if;
exception when undefined_object then
  raise notice 'Publication supabase_realtime absente : active le temps réel dans Database > Replication.';
end $$;

-- ── 6) Droits
do $$
declare f text;
begin
  foreach f in array array['edit_message(uuid,text)', 'delete_message(uuid)', 'react_message(uuid,text)', 'mark_conversation_read(uuid)',
    'my_unread_counts()', 'set_conversation_prefs(uuid,boolean,boolean)', 'create_group_conversation(text,uuid[])', 'search_my_messages(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ── 7) Durée d'expiration des messages (choisie par les membres)
create or replace function public.set_disappearing(p_conv uuid, p_seconds integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_conversation_member(p_conv) then
    return jsonb_build_object('success', false, 'error', 'Conversation introuvable.'); end if;
  if p_seconds is not null and p_seconds not in (3600, 86400, 604800, 2592000) then
    return jsonb_build_object('success', false, 'error', 'Durée non autorisée (1 h, 24 h, 7 j, 30 j, ou désactivé).'); end if;
  update public.conversations set disappear_seconds = p_seconds where id = p_conv;
  return jsonb_build_object('success', true);
end;
$$;

-- Suppression réelle des messages expirés et de leurs fichiers
create or replace function public.messages_purge_expired()
returns integer language plpgsql security definer set search_path = public, storage as $$
declare n integer; paths text[];
begin
  select coalesce(array_agg(media_url), '{}') into paths from public.messages
   where expires_at is not null and expires_at < now() and media_url ~ '^[0-9a-f-]{36}/';
  delete from storage.objects where bucket_id = 'chat-media' and name = any(paths);
  delete from public.message_reports where message_id in (select id from public.messages where expires_at is not null and expires_at < now());
  delete from public.messages where expires_at is not null and expires_at < now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.messages_purge_expired() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('xafearn-messages-expired') where exists (select 1 from cron.job where jobname = 'xafearn-messages-expired');
  perform cron.schedule('xafearn-messages-expired', '*/10 * * * *', 'select public.messages_purge_expired()');
exception when others then
  raise notice 'pg_cron non activé : les messages expirés sont masqués mais pas supprimés tant que pg_cron n''est pas actif.';
end $$;

-- ── 8) Fichiers privés (photos, audio, documents) : bucket privé + accès aux seuls membres
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 26214400, array[
  'image/jpeg','image/png','image/webp','image/gif',
  'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/mp3','audio/wav','audio/x-m4a','audio/aac',
  'application/pdf','text/plain','application/zip','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "chat_media_insert_member" on storage.objects;
create policy "chat_media_insert_member" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
              and public.is_conversation_member(split_part(name, '/', 1)::uuid));
drop policy if exists "chat_media_select_member" on storage.objects;
create policy "chat_media_select_member" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
         and public.is_conversation_member(split_part(name, '/', 1)::uuid));

-- ── 9) Signalement d'un message (sécurité des membres)
create table if not exists public.message_reports (
  id           uuid primary key default gen_random_uuid(),
  message_id   uuid not null,
  reporter_id  uuid not null,
  reason       text not null check (char_length(reason) between 3 and 300),
  status       text not null default 'open' check (status in ('open', 'closed')),
  created_at   timestamptz not null default now(),
  unique (message_id, reporter_id)
);
alter table public.message_reports enable row level security;
drop policy if exists "reports_select_admin" on public.message_reports;
create policy "reports_select_admin" on public.message_reports for select to authenticated using (public.is_admin());

create or replace function public.report_message(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select * into m from public.messages where id = p_id;
  if not found or m.sender_id = uid or not public.is_conversation_member(m.conversation_id) then
    return jsonb_build_object('success', false, 'error', 'Signalement impossible.'); end if;
  insert into public.message_reports (message_id, reporter_id, reason) values (p_id, uid, trim(p_reason))
    on conflict (message_id, reporter_id) do nothing;
  perform public.control_log('message_signale', null, jsonb_build_object('message', p_id));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.admin_list_message_reports()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select r.id, r.reason, r.created_at, m.id as message_id, m.content, m.message_type, m.media_url, m.conversation_id,
           m.sender_id, coalesce(p.full_name, 'Sans nom') as sender_name, count(*) over (partition by m.id) as reports
      from public.message_reports r join public.messages m on m.id = r.message_id
      left join public.profiles p on p.id = m.sender_id
     where r.status = 'open' limit 100) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_message_report(p_report uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare r record; v_path text;
begin
  perform public.control_assert_admin();
  select * into r from public.message_reports where id = p_report;
  if not found then return jsonb_build_object('success', false, 'error', 'Signalement introuvable.'); end if;
  if p_action = 'delete_message' then
    select media_url into v_path from public.messages where id = r.message_id;
    if v_path ~ '^[0-9a-f-]{36}/' then delete from storage.objects where bucket_id = 'chat-media' and name = v_path; end if;
    perform set_config('app.msg_delete', 'on', true);
    update public.messages set content = null, media_url = null, deleted_at = now() where id = r.message_id;
    perform set_config('app.msg_delete', 'off', true);
    update public.message_reports set status = 'closed' where message_id = r.message_id;
  else
    update public.message_reports set status = 'closed' where id = p_report;
  end if;
  perform public.control_log('message_signalement_' || p_action, null, jsonb_build_object('message', r.message_id));
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['set_disappearing(uuid,integer)', 'report_message(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['admin_list_message_reports()', 'admin_resolve_message_report(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
