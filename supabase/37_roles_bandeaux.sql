-- =====================================================================
-- XAFEARN — RÔLES DE L'ÉQUIPE (catalogue unique) ET GESTION DES BANDEAUX
-- À lancer APRÈS 10, 11 et 12. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- Un seul endroit définit les rôles : la base. L'interface et les droits le lisent.
-- =====================================================================

create table if not exists public.staff_role_catalog (
  role        text primary key check (role ~ '^[a-z_]{3,20}$'),
  label       text not null,
  description text not null,
  perms       text[] not null default '{}',
  enabled     boolean not null default true
);
alter table public.staff_role_catalog enable row level security;

insert into public.staff_role_catalog (role, label, description, perms) values
  ('finance', '💰 Finance', 'Trésorerie, retraits, alertes financières', array['overview','money','withdrawals','alerts','users_read','suspects']),
  ('moderation', '🛡️ Modération', 'Restrictions, suspensions, signalements', array['overview','alerts','users_read','users_act','suspects','reports','support']),
  ('support', '🎧 Support', 'Tickets et demandes des membres', array['overview','users_read','support','reports']),
  ('comms', '📣 Communication', 'Bandeaux, messages groupés, notifications', array['overview','comms','growth']),
  ('growth', '📈 Croissance', 'Campagnes, statistiques et parrainage', array['overview','growth','users_read']),
  ('viewer', '👁️ Lecture seule', 'Consulte les tableaux de bord, sans rien modifier', array['overview','audit','growth','users_read'])
on conflict (role) do update set label = excluded.label, description = excluded.description, perms = excluded.perms;

-- L'ancienne liste fermée de rôles est remplacée par le catalogue
alter table public.staff_roles drop constraint if exists staff_roles_role_check;

-- Les rôles attribués doivent exister dans le catalogue
do $$ begin
  alter table public.staff_roles add constraint staff_roles_catalog_fk foreign key (role) references public.staff_role_catalog(role);
exception when duplicate_object then null; when others then raise notice 'Lien catalogue non créé : %', sqlerrm; end $$;

-- Permissions d'un membre = union des permissions de ses rôles actifs
create or replace function public.control_perms_for(p_uid uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_uid is null then return '{}'; end if;
  if public.control_is_super(p_uid) then
    return array['overview','money','money_write','withdrawals','alerts','users_read','users_act','users_block','suspects','growth','comms','errors','audit','support','reports','team','team_manage'];
  end if;
  return coalesce((
    select array_agg(distinct p) from public.staff_roles sr
      join public.staff_role_catalog c on c.role = sr.role and c.enabled
      cross join lateral unnest(c.perms) p
     where sr.user_id = p_uid), '{}');
end;
$$;

-- Attribution : seulement les rôles actifs du catalogue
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
    if not exists (select 1 from public.staff_role_catalog where role = r and enabled) then
      return jsonb_build_object('success', false, 'error', 'Rôle inconnu ou désactivé : ' || r);
    end if;
  end loop;
  delete from public.staff_roles where user_id = p_user_id;
  insert into public.staff_roles (user_id, role, granted_by) select p_user_id, x, v_admin from unnest(coalesce(p_roles, '{}')) x;
  perform public.control_log('equipe_modifiee', array[p_user_id], jsonb_build_object('roles', p_roles));
  return jsonb_build_object('success', true);
end;
$$;

-- Catalogue des rôles pour l'interface
create or replace function public.control_role_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('team');
  return coalesce((select jsonb_agg(jsonb_build_object('role', role, 'label', label, 'description', description, 'perms', perms) order by role)
                   from public.staff_role_catalog where enabled), '[]'::jsonb);
end;
$$;

-- Bandeaux : suppression d'un bandeau, ou retrait de tous les bandeaux actifs
create or replace function public.control_announcement_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_perm('comms');
  delete from public.announcements where id = p_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Bandeau introuvable.'); end if;
  perform public.control_log('annonce_supprimee', null, jsonb_build_object('id', p_id));
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.control_announcements_retire_all()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  perform public.control_assert_perm('comms');
  update public.announcements set active = false where active;
  get diagnostics n = row_count;
  perform public.control_log('annonces_retirees', null, jsonb_build_object('nombre', n));
  return jsonb_build_object('success', true, 'retires', n);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['control_perms_for(uuid)', 'control_staff_set(uuid,text[])', 'control_role_catalog()',
    'control_announcement_delete(uuid)', 'control_announcements_retire_all()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
