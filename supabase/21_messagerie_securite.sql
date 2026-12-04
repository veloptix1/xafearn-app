-- =====================================================================
-- XAFEARN — MESSAGERIE : messages privés réellement privés
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- Corrige : tout le monde pouvait LIRE tous les messages, MODIFIER le contenu
-- de n'importe quel message, et créer une conversation / un message au nom d'un autre.
-- =====================================================================

-- 1) Supprimer les règles trop permissives
drop policy if exists "Users can read messages" on public.messages;                 -- USING true
drop policy if exists "Users can update messages read status" on public.messages;   -- USING true
drop policy if exists "Users can update reactions" on public.messages;              -- USING true
drop policy if exists "Users can insert messages" on public.messages;
drop policy if exists "Users can send messages" on public.messages;
drop policy if exists "Users can insert conversations" on public.conversations;     -- sans contrôle

-- 2) Fonction : l'utilisateur fait-il partie de la conversation ?
create or replace function public.is_conversation_member(p_conv uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.conversations c where c.id = p_conv and (c.user1_id = auth.uid() or c.user2_id = auth.uid()))
      or exists (select 1 from public.conversation_participants cp where cp.conversation_id = p_conv and cp.user_id = auth.uid());
$$;
revoke all on function public.is_conversation_member(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;

-- 3) Lecture : seulement les membres
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (public.is_conversation_member(conversation_id));

-- 4) Envoi : seulement en son nom, et seulement dans une conversation dont on est membre
drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

-- 5) Mise à jour (réactions, lu) : seulement pour les membres
drop policy if exists "messages_update_member" on public.messages;
create policy "messages_update_member" on public.messages
  for update to authenticated
  using (public.is_conversation_member(conversation_id))
  with check (public.is_conversation_member(conversation_id));

-- 6) Le contenu, l'auteur et la conversation d'un message ne peuvent jamais changer
create or replace function public.messages_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.content is distinct from old.content
     or new.sender_id is distinct from old.sender_id
     or new.conversation_id is distinct from old.conversation_id then
    raise exception 'Un message envoyé ne peut pas être modifié.';
  end if;
  return new;
end;
$$;
revoke all on function public.messages_guard() from public, anon, authenticated;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before update on public.messages for each row execute function public.messages_guard();

-- 7) Création de conversation : seulement en tant qu'un des deux participants
drop policy if exists "conversations_insert_self" on public.conversations;
create policy "conversations_insert_self" on public.conversations
  for insert to authenticated
  with check (user1_id = auth.uid() or user2_id = auth.uid());
