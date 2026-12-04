-- =====================================================================
-- XAFEARN — RÉSEAU & MESSAGES : profils publics sûrs, blocage, conversations
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable, ne supprime aucune donnée.
-- =====================================================================

-- 1) Profil public : seulement les infos utiles, JAMAIS le solde, l'e-mail ou le téléphone
create or replace function public.get_public_profile(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb; v_me uuid := auth.uid(); v_blocked boolean := false;
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select to_jsonb(p) into v from public.profiles p where p.id = p_id;
  if v is null then return jsonb_build_object('success', false, 'error', 'Profil introuvable'); end if;

  if v_me <> p_id then
    select exists (select 1 from public.user_blocks b
                    where (b.blocker_id = v_me and b.blocked_id = p_id) or (b.blocker_id = p_id and b.blocked_id = v_me))
      into v_blocked;
  end if;

  return jsonb_build_object(
    'success', true,
    'is_me', v_me = p_id,
    'blocked', v_blocked,
    'profile', jsonb_build_object(
      'id', p_id,
      'full_name', coalesce(v ->> 'full_name', 'Utilisateur'),
      'city', v ->> 'city',
      'level', v ->> 'level',
      'bio', left(v ->> 'bio', 300),
      'avatar_url', v ->> 'avatar_url'),
    'stats', jsonb_build_object(
      'followers', (select count(*) from public.follows where following_id = p_id),
      'following', (select count(*) from public.follows where follower_id = p_id),
      'posts', (select count(*) from public.posts where user_id = p_id)));
end;
$$;

-- 2) Blocage entre utilisateurs
create table if not exists public.user_blocks (
  blocker_id uuid not null,
  blocked_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists "blocks_select_own" on public.user_blocks;
create policy "blocks_select_own" on public.user_blocks for select to authenticated using (blocker_id = auth.uid());

create or replace function public.toggle_block(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_me uuid := auth.uid(); v_exists boolean;
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_user_id = v_me then return jsonb_build_object('success', false, 'error', 'Action impossible sur ton propre compte.'); end if;
  select exists (select 1 from public.user_blocks where blocker_id = v_me and blocked_id = p_user_id) into v_exists;
  if v_exists then
    delete from public.user_blocks where blocker_id = v_me and blocked_id = p_user_id;
    -- on retire aussi les abonnements dans les deux sens
    delete from public.follows where (follower_id = v_me and following_id = p_user_id) or (follower_id = p_user_id and following_id = v_me);
    return jsonb_build_object('success', true, 'blocked', false);
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (v_me, p_user_id);
  delete from public.follows where (follower_id = v_me and following_id = p_user_id) or (follower_id = p_user_id and following_id = v_me);
  return jsonb_build_object('success', true, 'blocked', true);
end;
$$;

-- 3) Ouvrir une conversation : seulement si aucun des deux n'a bloqué l'autre
create or replace function public.start_conversation(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_me uuid := auth.uid(); v_conv uuid; v_blocked boolean;
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if p_user_id = v_me then return jsonb_build_object('success', false, 'error', 'Tu ne peux pas t''écrire à toi-même.'); end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    return jsonb_build_object('success', false, 'error', 'Utilisateur introuvable.');
  end if;
  select exists (select 1 from public.user_blocks b
                  where (b.blocker_id = v_me and b.blocked_id = p_user_id) or (b.blocker_id = p_user_id and b.blocked_id = v_me))
    into v_blocked;
  if v_blocked then return jsonb_build_object('success', false, 'error', 'Conversation impossible avec cet utilisateur.'); end if;

  select id into v_conv from public.conversations
   where (user1_id = v_me and user2_id = p_user_id) or (user1_id = p_user_id and user2_id = v_me)
   limit 1;
  if v_conv is null then
    insert into public.conversations (user1_id, user2_id) values (v_me, p_user_id) returning id into v_conv;
  end if;
  return jsonb_build_object('success', true, 'conversation_id', v_conv);
end;
$$;

-- 4) Droits : seulement les connectés
do $$
declare f text;
begin
  foreach f in array array['get_public_profile(uuid)', 'toggle_block(uuid)', 'start_conversation(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
