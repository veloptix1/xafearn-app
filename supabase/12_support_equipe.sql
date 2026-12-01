-- =====================================================================
-- XAFEARN — TOUR DE CONTRÔLE, PARTIE 3 : support, signalements, équipe, double validation
-- À exécuter dans Supabase > SQL Editor (tout le fichier d'un coup), APRÈS 10 et 11. À relancer EN DERNIER
-- si tu relances 10 ou 11 un jour (la dernière ligne réapplique les droits par rôle).
--
--   1. ÉQUIPE         : rôles « finance », « modération », « support » en plus de l'administrateur.
--                       Chacun ne voit et n'utilise que ce qui le concerne (le serveur refuse le reste).
--   2. SUPPORT        (nouvelles tables help_tickets / help_messages : l ancien support_tickets du site n est pas touché) : les utilisateurs ouvrent des tickets (retrait, paiement, contestation d'une restriction…),
--                       l'équipe répond depuis la tour de contrôle ; l'utilisateur est notifié.
--   3. SIGNALEMENTS   : les utilisateurs signalent une publication, un produit ou un compte ; la modération
--                       traite (écarter, avertir, restreindre l'auteur, supprimer le contenu).
--   4. DOUBLE VALIDATION des gros retraits : au-dessus d'un seuil, deux personnes différentes doivent approuver.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 1) ÉQUIPE ET DROITS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.staff_roles (
  user_id     uuid not null,
  role        text not null check (role in ('finance', 'moderation', 'support')),
  granted_by  uuid,
  created_at  timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.staff_roles enable row level security;

create or replace function public.control_is_super(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = p_uid and (p.role = 'admin' or coalesce((to_jsonb(p) ->> 'is_admin')::boolean, false)));
$$;

create or replace function public.control_perms_for(p_uid uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_roles text[];
begin
  if p_uid is null then return '{}'; end if;
  if public.control_is_super(p_uid) then
    return array['overview','money','money_write','withdrawals','alerts','users_read','users_act','users_block','suspects','growth','comms','errors','audit','support','reports','team'];
  end if;
  select coalesce(array_agg(role), '{}') into v_roles from public.staff_roles where user_id = p_uid;
  return coalesce((
    select array_agg(distinct perm) from (
      select unnest(case r
        when 'finance'    then array['overview','money','withdrawals','alerts','users_read','suspects']
        when 'moderation' then array['overview','alerts','users_read','users_act','suspects','reports','support']
        when 'support'    then array['overview','users_read','support','reports']
        else array[]::text[] end) as perm
      from unnest(v_roles) r) t), '{}');
end;
$$;

create or replace function public.control_my_perms()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('super', false, 'roles', '[]'::jsonb, 'perms', '[]'::jsonb); end if;
  return jsonb_build_object(
    'super', public.control_is_super(uid),
    'roles', coalesce((select jsonb_agg(role order by role) from public.staff_roles where user_id = uid), '[]'::jsonb),
    'perms', to_jsonb(public.control_perms_for(uid)));
end;
$$;

create or replace function public.control_assert_perm(p_perm text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not (p_perm = any (public.control_perms_for(uid))) then
    raise exception 'Accès non autorisé pour ton rôle';
  end if;
  return uid;
end;
$$;

-- Notifie tous ceux qui ont un droit donné (administrateurs + rôles concernés)
create or replace function public.control_notify_perm(p_perm text, p_title text, p_message text, p_link text default '/dashboard/admin/controle')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, message, link)
  select u.id, p_title, left(p_message, 200), p_link
    from (select p.id from public.profiles p where public.control_is_super(p.id)
          union select user_id from public.staff_roles) u
   where p_perm = any (public.control_perms_for(u.id));
end;
$$;

create or replace function public.control_staff_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('team');
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.super desc, t.full_name) from (
      select p.id as user_id, p.full_name, au.email, public.control_is_super(p.id) as super,
             coalesce((select array_agg(role order by role) from public.staff_roles s where s.user_id = p.id), '{}') as roles
        from public.profiles p left join auth.users au on au.id = p.id
       where public.control_is_super(p.id) or exists (select 1 from public.staff_roles s where s.user_id = p.id)) t), '[]'::jsonb);
end;
$$;

create or replace function public.control_staff_set(p_user_id uuid, p_roles text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_admin uuid := public.control_assert_perm('team'); r text;
begin
  if public.control_is_super(p_user_id) then
    return jsonb_build_object('success', false, 'error', 'Un administrateur a déjà tous les droits.');
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    return jsonb_build_object('success', false, 'error', 'Utilisateur introuvable');
  end if;
  foreach r in array coalesce(p_roles, '{}') loop
    if r not in ('finance', 'moderation', 'support') then
      return jsonb_build_object('success', false, 'error', 'Rôle inconnu : ' || r);
    end if;
  end loop;
  delete from public.staff_roles where user_id = p_user_id;
  insert into public.staff_roles (user_id, role, granted_by) select p_user_id, x, v_admin from unnest(coalesce(p_roles, '{}')) x;
  perform public.control_log('equipe_modifiee', array[p_user_id], jsonb_build_object('roles', p_roles));
  if array_length(p_roles, 1) is not null then
    insert into public.notifications (user_id, title, message, link)
    values (p_user_id, 'Tu rejoins l''équipe XAFEARN 🛡️', 'Tes rôles : ' || array_to_string(p_roles, ', ') || '. Ouvre la tour de contrôle depuis l''espace admin.', '/dashboard/admin/controle');
  end if;
  return jsonb_build_object('success', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 2) SUPPORT : TICKETS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.help_tickets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  subject       text not null,
  category      text not null default 'autre',
  status        text not null default 'open' check (status in ('open', 'answered', 'closed')),
  priority      text not null default 'normal' check (priority in ('normal', 'high')),
  assigned_to   uuid,
  last_sender   text not null default 'user',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists help_tickets_user_idx   on public.help_tickets (user_id, updated_at desc);
create index if not exists help_tickets_status_idx on public.help_tickets (status, priority, updated_at);
create table if not exists public.help_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.help_tickets (id) on delete cascade,
  sender_id   uuid,
  is_staff    boolean not null default false,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists help_messages_ticket_idx on public.help_messages (ticket_id, created_at);
alter table public.help_tickets  enable row level security;
alter table public.help_messages enable row level security;

create or replace function public.support_create_ticket(p_subject text, p_category text, p_message text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  v_prio text;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if length(trim(coalesce(p_subject, ''))) not between 3 and 120 or length(trim(coalesce(p_message, ''))) not between 5 and 2000 then
    return jsonb_build_object('success', false, 'error', 'Sujet (3-120 caractères) et message (5-2000 caractères) requis.');
  end if;
  if p_category not in ('paiement', 'retrait', 'compte', 'tache', 'bug', 'contestation', 'autre') then
    return jsonb_build_object('success', false, 'error', 'Catégorie invalide');
  end if;
  if (select count(*) from public.help_tickets where user_id = uid and status <> 'closed') >= 5 then
    return jsonb_build_object('success', false, 'error', 'Tu as déjà 5 demandes en cours. Attends nos réponses ou clos-en une.');
  end if;
  if (select count(*) from public.help_tickets where user_id = uid and created_at > now() - interval '24 hours') >= 10 then
    return jsonb_build_object('success', false, 'error', 'Trop de demandes aujourd''hui. Réessaie demain.');
  end if;

  v_prio := case when p_category in ('retrait', 'paiement', 'contestation') then 'high' else 'normal' end;
  insert into public.help_tickets (user_id, subject, category, priority) values (uid, trim(p_subject), p_category, v_prio) returning id into v_id;
  insert into public.help_messages (ticket_id, sender_id, is_staff, body) values (v_id, uid, false, trim(p_message));
  perform public.control_notify_perm('support', case when v_prio = 'high' then '🎫 Ticket prioritaire' else '🎫 Nouveau ticket' end, trim(p_subject));
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

create or replace function public.support_my_tickets()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.updated_at desc) from (
      select id, subject, category, status, last_sender, updated_at, created_at from public.help_tickets where user_id = uid order by updated_at desc limit 50) t), '[]'::jsonb);
end;
$$;

create or replace function public.support_ticket_thread(p_ticket_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v jsonb;
begin
  if uid is null then return jsonb_build_object('error', 'Non connecté'); end if;
  select jsonb_build_object(
      'ticket', jsonb_build_object('id', t.id, 'subject', t.subject, 'category', t.category, 'status', t.status, 'created_at', t.created_at),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('body', m.body, 'is_staff', m.is_staff, 'created_at', m.created_at) order by m.created_at)
                              from public.help_messages m where m.ticket_id = t.id), '[]'::jsonb))
    into v from public.help_tickets t where t.id = p_ticket_id and t.user_id = uid;
  return coalesce(v, jsonb_build_object('error', 'Demande introuvable'));
end;
$$;

create or replace function public.support_reply(p_ticket_id uuid, p_message text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); t record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if length(trim(coalesce(p_message, ''))) not between 2 and 2000 then
    return jsonb_build_object('success', false, 'error', 'Message de 2 à 2000 caractères requis.');
  end if;
  select * into t from public.help_tickets where id = p_ticket_id and user_id = uid for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Demande introuvable'); end if;
  if (select count(*) from public.help_messages where sender_id = uid and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('success', false, 'error', 'Trop de messages. Réessaie dans un moment.');
  end if;
  insert into public.help_messages (ticket_id, sender_id, is_staff, body) values (p_ticket_id, uid, false, trim(p_message));
  update public.help_tickets set status = 'open', last_sender = 'user', updated_at = now() where id = p_ticket_id;
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.support_close(p_ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.help_tickets set status = 'closed', updated_at = now() where id = p_ticket_id and user_id = auth.uid();
  return jsonb_build_object('success', true);
end;
$$;

-- Côté équipe
create or replace function public.control_support_list(p_status text default 'open', p_limit integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('support');
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
      select s.id, s.user_id, p.full_name, s.subject, s.category, s.status, s.priority, s.last_sender, s.created_at, s.updated_at,
             ap.full_name as assigned_name, s.assigned_to,
             (select left(m.body, 120) from public.help_messages m where m.ticket_id = s.id order by m.created_at desc limit 1) as last_message
        from public.help_tickets s
        left join public.profiles p  on p.id  = s.user_id
        left join public.profiles ap on ap.id = s.assigned_to
       where case coalesce(p_status, 'open') when 'all' then true when 'open' then s.status = 'open' when 'answered' then s.status = 'answered' else s.status = 'closed' end
       order by (s.priority = 'high') desc, s.updated_at asc
       limit greatest(1, least(coalesce(p_limit, 60), 200))) t), '[]'::jsonb);
end;
$$;

create or replace function public.control_support_thread(p_ticket_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  perform public.control_assert_perm('support');
  select jsonb_build_object(
      'ticket', to_jsonb(t) || jsonb_build_object('full_name', p.full_name, 'phone', p.phone),
      'restrictions', coalesce((select jsonb_agg(jsonb_build_object('feature', r.feature, 'reason', r.reason, 'expires_at', r.expires_at))
                                  from public.user_restrictions r where r.user_id = t.user_id and r.active and (r.expires_at is null or r.expires_at > now())), '[]'::jsonb),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('body', m.body, 'is_staff', m.is_staff, 'created_at', m.created_at, 'sender_name', sp.full_name) order by m.created_at)
                              from public.help_messages m left join public.profiles sp on sp.id = m.sender_id where m.ticket_id = t.id), '[]'::jsonb))
    into v from public.help_tickets t left join public.profiles p on p.id = t.user_id where t.id = p_ticket_id;
  return coalesce(v, jsonb_build_object('error', 'Ticket introuvable'));
end;
$$;

create or replace function public.control_support_reply(p_ticket_id uuid, p_message text, p_close boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := public.control_assert_perm('support'); t record;
begin
  if length(trim(coalesce(p_message, ''))) not between 2 and 2000 then
    return jsonb_build_object('success', false, 'error', 'Message de 2 à 2000 caractères requis.');
  end if;
  select * into t from public.help_tickets where id = p_ticket_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Ticket introuvable'); end if;
  insert into public.help_messages (ticket_id, sender_id, is_staff, body) values (p_ticket_id, uid, true, trim(p_message));
  update public.help_tickets
     set status = case when p_close then 'closed' else 'answered' end, last_sender = 'staff', updated_at = now(), assigned_to = coalesce(assigned_to, uid)
   where id = p_ticket_id;
  insert into public.notifications (user_id, title, message, link)
  values (t.user_id, '💬 Réponse du support', left(trim(p_message), 140), '/dashboard/support');
  perform public.control_log('ticket_repondu', array[t.user_id], jsonb_build_object('ticket', p_ticket_id, 'clos', p_close));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.control_support_set_status(p_ticket_id uuid, p_status text, p_assign_me boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := public.control_assert_perm('support');
begin
  if p_status not in ('open', 'answered', 'closed') then return jsonb_build_object('success', false, 'error', 'Statut invalide'); end if;
  update public.help_tickets
     set status = p_status, updated_at = now(), assigned_to = case when p_assign_me then uid else assigned_to end
   where id = p_ticket_id;
  return jsonb_build_object('success', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 3) SIGNALEMENTS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.content_reports (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  reporter_id   uuid not null,
  target_type   text not null check (target_type in ('post', 'product', 'user')),
  target_id     text not null,
  target_owner  uuid,
  reason        text not null,
  details       text,
  status        text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  handled_by    uuid,
  handled_at    timestamptz,
  action        text
);
create unique index if not exists content_reports_once on public.content_reports (reporter_id, target_type, target_id);
create index if not exists content_reports_target_idx on public.content_reports (target_type, target_id, status);
alter table public.content_reports enable row level security;

create or replace function public.report_content(p_type text, p_target_id text, p_reason text, p_details text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_owner uuid; v_n integer;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_type not in ('post', 'product', 'user') or p_reason not in ('spam', 'arnaque', 'contenu_inapproprie', 'faux_compte', 'autre') or length(coalesce(p_target_id, '')) not between 1 and 64 then
    return jsonb_build_object('success', false, 'error', 'Signalement invalide');
  end if;
  if (select count(*) from public.content_reports where reporter_id = uid and created_at > now() - interval '24 hours') >= 10 then
    return jsonb_build_object('success', false, 'error', 'Trop de signalements aujourd''hui.');
  end if;
  begin
    if p_type = 'post' then execute 'select user_id from public.posts where id::text = $1' into v_owner using p_target_id;
    elsif p_type = 'product' then execute 'select seller_id from public.digital_products where id::text = $1' into v_owner using p_target_id;
    else v_owner := nullif(p_target_id, '')::uuid;
    end if;
  exception when others then v_owner := null;
  end;
  if v_owner = uid then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas signaler ton propre contenu.'); end if;

  insert into public.content_reports (reporter_id, target_type, target_id, target_owner, reason, details)
  values (uid, p_type, p_target_id, v_owner, p_reason, left(nullif(trim(coalesce(p_details, '')), ''), 500))
  on conflict (reporter_id, target_type, target_id) do nothing;

  select count(*) into v_n from public.content_reports where target_type = p_type and target_id = p_target_id and status = 'open';
  if v_n >= 3 then
    perform public.control_raise_alert('warning', 'reports_pile', v_owner, v_n || ' signalements sur un même contenu (' || p_type || ')', 'reports:' || p_type || ':' || p_target_id);
  end if;
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.control_reports_list(p_status text default 'open')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('reports');
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.reports desc, t.last_at desc) from (
      select r.target_type, r.target_id, max(r.target_owner::text) as owner_id, max(op.full_name) as owner_name,
             count(*) as reports, array_agg(distinct r.reason) as reasons, max(r.created_at) as last_at,
             max(r.details) filter (where r.details is not null) as sample_detail,
             case r.target_type
               when 'post' then (select coalesce(to_jsonb(p) ->> 'content', to_jsonb(p) ->> 'caption', to_jsonb(p) ->> 'text', to_jsonb(p) ->> 'description') from public.posts p where p.id::text = r.target_id limit 1)
               when 'product' then (select coalesce(to_jsonb(d) ->> 'name', to_jsonb(d) ->> 'description') from public.digital_products d where d.id::text = r.target_id limit 1)
             end as preview
        from public.content_reports r left join public.profiles op on op.id = r.target_owner
       where r.status = case when coalesce(p_status, 'open') = 'open' then 'open' else r.status end
         and (coalesce(p_status, 'open') = 'open' or r.status <> 'open')
       group by r.target_type, r.target_id limit 100) t), '[]'::jsonb);
exception when undefined_table then
  return '[]'::jsonb;
end;
$$;

create or replace function public.control_report_resolve(p_type text, p_target_id text, p_action text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid     uuid := public.control_assert_perm('reports');
  v_owner uuid;
  v_status text := 'resolved';
begin
  if p_action not in ('dismiss', 'warn', 'restrict', 'delete') then
    return jsonb_build_object('success', false, 'error', 'Action inconnue');
  end if;
  select max(target_owner::text)::uuid into v_owner from public.content_reports where target_type = p_type and target_id = p_target_id;

  if p_action in ('restrict', 'delete') then
    perform public.control_assert_perm('users_act');
  end if;
  if p_action = 'dismiss' then v_status := 'dismissed'; end if;

  if p_action = 'warn' and v_owner is not null then
    insert into public.notifications (user_id, title, message, link)
    values (v_owner, '⚠️ Avertissement', coalesce(nullif(trim(p_note), ''), 'Un de tes contenus a été signalé et ne respecte pas nos règles.'), '/dashboard');
  elsif p_action = 'restrict' and v_owner is not null and not public.control_is_super(v_owner) then
    update public.user_restrictions set active = false where user_id = v_owner and feature = 'messages' and active;
    insert into public.user_restrictions (user_id, feature, reason, created_by, expires_at)
    values (v_owner, 'messages', coalesce(nullif(trim(p_note), ''), 'Contenu signalé'), uid, now() + interval '7 days');
  elsif p_action = 'delete' then
    begin
      if p_type = 'post' then execute 'delete from public.posts where id::text = $1' using p_target_id;
      elsif p_type = 'product' then execute 'delete from public.digital_products where id::text = $1' using p_target_id;
      end if;
    exception when others then
      return jsonb_build_object('success', false, 'error', 'Suppression impossible : ' || sqlerrm);
    end;
    if v_owner is not null then
      insert into public.notifications (user_id, title, message, link)
      values (v_owner, 'Contenu supprimé', coalesce(nullif(trim(p_note), ''), 'Un de tes contenus a été supprimé par la modération.'), '/dashboard');
    end if;
  end if;

  update public.content_reports set status = v_status, handled_by = uid, handled_at = now(), action = p_action
   where target_type = p_type and target_id = p_target_id and status = 'open';
  perform public.control_log('signalement_' || p_action, case when v_owner is null then null else array[v_owner] end,
                             jsonb_build_object('type', p_type, 'cible', p_target_id, 'note', p_note));
  return jsonb_build_object('success', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 4) DOUBLE VALIDATION DES GROS RETRAITS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.withdrawal_approvals (
  withdrawal_id  uuid not null,
  approver_id    uuid not null,
  created_at     timestamptz not null default now(),
  primary key (withdrawal_id, approver_id)
);
alter table public.withdrawal_approvals enable row level security;

-- (re)définit control_set_limit avec la clé « dual_approval »
create or replace function public.control_set_limit(p_key text, p_value numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_setting text;
begin
  perform public.control_assert_admin();
  v_setting := case p_key when 'user_daily' then 'limit_withdraw_user_daily' when 'global_daily' then 'limit_withdraw_global_daily'
                          when 'auto_hold_score' then 'control_auto_hold_score' when 'dual_approval' then 'control_dual_approval_threshold' end;
  if v_setting is null or coalesce(p_value, -1) < 0 then
    return jsonb_build_object('success', false, 'error', 'Valeurs invalides');
  end if;
  insert into public.app_settings (key, value, updated_at) values (v_setting, p_value::text, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  perform public.control_log('limite_modifiee', null, jsonb_build_object('cle', p_key, 'valeur', p_value));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.control_withdrawal_policy()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('withdrawals');
  return jsonb_build_object('threshold', coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'control_dual_approval_threshold'), 0));
end;
$$;

create or replace function public.control_withdrawal_approvals(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('withdrawals');
  return coalesce((select jsonb_object_agg(a.withdrawal_id::text, a.names) from (
      select wa.withdrawal_id, jsonb_agg(jsonb_build_object('id', wa.approver_id, 'name', p.full_name)) as names
        from public.withdrawal_approvals wa left join public.profiles p on p.id = wa.approver_id
       where wa.withdrawal_id = any (p_ids) group by wa.withdrawal_id) a), '{}'::jsonb);
end;
$$;

-- Traitement réel, au nom d'un administrateur (le contrôle d'accès a déjà eu lieu ci-dessus)
create or replace function public.control_process_withdrawal_internal(p_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_fn    text;
  v_res   jsonb;
begin
  select p.id into v_admin from public.profiles p where public.control_is_super(p.id)
   order by (p.id = auth.uid()) desc, (to_jsonb(p) ->> 'created_at') limit 1;
  v_fn := case when to_regprocedure('public.admin_process_withdrawal__inner(uuid,uuid,text)') is not null
               then 'admin_process_withdrawal__inner' else 'admin_process_withdrawal' end;
  execute format('select to_jsonb(public.%I($1, $2, $3))', v_fn) into v_res using p_id, v_admin, p_action;
  return coalesce(v_res, '{}'::jsonb);
end;
$$;

create or replace function public.control_withdrawal_decide(p_id uuid, p_action text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid  uuid := public.control_assert_perm('withdrawals');
  w    record;
  thr  numeric := coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'control_dual_approval_threshold'), 0);
  n    integer;
  res  jsonb;
begin
  if p_action not in ('approve', 'reject') then return jsonb_build_object('success', false, 'error', 'Action inconnue'); end if;
  select id, user_id, amount, status into w from public.withdrawals where id = p_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Retrait introuvable'); end if;
  if w.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Ce retrait est déjà traité.'); end if;

  if p_action = 'approve' and thr > 0 and w.amount >= thr then
    insert into public.withdrawal_approvals (withdrawal_id, approver_id) values (p_id, uid) on conflict do nothing;
    select count(distinct approver_id) into n from public.withdrawal_approvals where withdrawal_id = p_id;
    if n < 2 then
      perform public.control_log('retrait_validation_1', array[w.user_id], jsonb_build_object('retrait', p_id, 'montant', w.amount));
      perform public.control_notify_perm('withdrawals', '✅ 1/2 validations', 'Un retrait de ' || round(w.amount) || ' F attend une seconde validation.');
      return jsonb_build_object('success', true, 'final', false, 'approvals', n, 'message', 'Première validation enregistrée : une seconde personne doit confirmer.');
    end if;
  end if;

  res := public.control_process_withdrawal_internal(p_id, p_action);
  if res ? 'success' and (res ->> 'success') = 'false' then
    return jsonb_build_object('success', false, 'error', coalesce(res ->> 'error', 'Traitement refusé'));
  end if;
  delete from public.withdrawal_approvals where withdrawal_id = p_id;
  perform public.control_log(case when p_action = 'approve' then 'retrait_approuve' else 'retrait_rejete' end, array[w.user_id],
                             jsonb_build_object('retrait', p_id, 'montant', w.amount, 'note', p_note));
  return jsonb_build_object('success', true, 'final', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 5) DROITS PAR RÔLE : réécrit le contrôle d'accès de chaque fonction de la tour de contrôle
--    (ex. « finance » ne peut pas bloquer un compte ; « support » ne voit pas la trésorerie)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.control_apply_permissions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  m record; r record; v_def text; v_new text; n integer := 0;
begin
  for m in select * from (values
      ('control_overview','overview'), ('control_health','overview'), ('control_live_feed','overview'), ('control_get_global_features','overview'),
      ('control_search_users','users_read'), ('control_user_360','users_read'),
      ('control_user_ledger','money'), ('control_treasury','money'), ('control_ledger_overview','money'), ('control_get_economy','money'), ('control_export','money'),
      ('control_set_restriction','users_act'), ('control_ban_users','users_act'), ('control_unban_users','users_act'),
      ('control_force_logout','users_act'), ('control_dismiss_suspect','users_act'),
      ('control_set_global_feature','money_write'), ('control_set_cap','money_write'), ('control_set_limit','money_write'), ('control_purge_now','money_write'),
      ('control_suspects','suspects'), ('control_audit_log','audit'), ('control_withdrawal_queue','withdrawals'),
      ('control_run_rules','alerts'), ('control_alerts_list','alerts'), ('control_resolve_alert','alerts'), ('control_digest_now','alerts'),
      ('control_growth','growth'), ('control_campaign_stats','growth'), ('control_ip_clusters','growth'),
      ('control_announcement_save','comms'), ('control_announcement_toggle','comms'), ('control_announcements_list','comms'), ('control_broadcast','comms'),
      ('control_errors','errors'), ('control_errors_clear','errors')
    ) as v(fn, perm)
  loop
    for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = m.fn loop
      v_def := pg_get_functiondef(r.oid);
      if position('public.control_assert_admin()' in v_def) > 0 then
        v_new := replace(v_def, 'public.control_assert_admin()', format('public.control_assert_perm(%L)', m.perm));
        if m.fn = 'control_ban_users' and position('control_assert_perm(''users_block'')' in v_new) = 0 then
          v_new := replace(v_new, E'begin\n  if not p_block and', E'begin\n  if p_block then perform public.control_assert_perm(''users_block''); end if;\n  if not p_block and');
        end if;
        execute v_new;
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end;
$$;
revoke all on function public.control_apply_permissions() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- DROITS D'EXÉCUTION
-- ─────────────────────────────────────────────────────────────────────
revoke all on function public.control_is_super(uuid)                  from public, anon, authenticated;
revoke all on function public.control_perms_for(uuid)                 from public, anon, authenticated;
revoke all on function public.control_notify_perm(text, text, text, text) from public, anon, authenticated;
revoke all on function public.control_process_withdrawal_internal(uuid, text) from public, anon, authenticated;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('control_my_perms','control_assert_perm','control_staff_list','control_staff_set',
                               'support_create_ticket','support_my_tickets','support_ticket_thread','support_reply','support_close',
                               'control_support_list','control_support_thread','control_support_reply','control_support_set_status',
                               'report_content','control_reports_list','control_report_resolve',
                               'control_withdrawal_policy','control_withdrawal_approvals','control_withdrawal_decide','control_set_limit')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;

-- Applique les droits par rôle (À REFAIRE si tu recrées une fonction de la tour de contrôle : select control_apply_permissions();)
select public.control_apply_permissions();
