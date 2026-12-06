-- =====================================================================
-- XAFEARN — NOTIFICATIONS DU FIL (commentaires, j'aime, cadeaux)
-- Envoyées par la base : fiables, pas de code côté téléphone. Anti-spam : un « j'aime » notifie
-- au plus une fois toutes les 30 minutes par publication. Aucune notification à soi-même.
-- À lancer après 44 et 45. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_owner uuid; v_name text;
begin
  select user_id into v_owner from public.posts where id = NEW.post_id;
  if v_owner is not null and v_owner <> NEW.user_id then
    select coalesce(nullif(full_name, ''), 'Un membre') into v_name from public.profiles where id = NEW.user_id;
    insert into public.notifications (user_id, title, message, link)
    values (v_owner, 'Nouveau commentaire', v_name || ' a commenté ta publication : ' || left(NEW.content, 80), '/fil#' || NEW.post_id);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.notify_post_comment() from public, anon, authenticated;
drop trigger if exists notify_post_comment on public.post_comments;
create trigger notify_post_comment after insert on public.post_comments
  for each row execute function public.notify_post_comment();

create or replace function public.notify_post_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_owner uuid; v_name text;
begin
  select user_id into v_owner from public.posts where id = NEW.post_id;
  if v_owner is not null and v_owner <> NEW.user_id
     and not exists (select 1 from public.notifications n
                      where n.user_id = v_owner and n.title = 'Nouveau j''aime'
                        and n.link = '/fil#' || NEW.post_id and n.created_at > now() - interval '30 minutes') then
    select coalesce(nullif(full_name, ''), 'Un membre') into v_name from public.profiles where id = NEW.user_id;
    insert into public.notifications (user_id, title, message, link)
    values (v_owner, 'Nouveau j''aime', v_name || ' a aimé ta publication.', '/fil#' || NEW.post_id);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.notify_post_like() from public, anon, authenticated;
drop trigger if exists notify_post_like on public.post_likes;
create trigger notify_post_like after insert on public.post_likes
  for each row execute function public.notify_post_like();

create or replace function public.notify_post_gift()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_receiver uuid; v_name text;
begin
  select user_id into v_receiver from public.posts where id = NEW.post_id;
  if v_receiver is not null and v_receiver <> NEW.user_id then
    select coalesce(nullif(full_name, ''), 'Un membre') into v_name from public.profiles where id = NEW.user_id;
    insert into public.notifications (user_id, title, message, link)
    values (v_receiver, 'Nouveau jeton reçu', v_name || ' t''a offert un jeton sur ta publication.', '/fil#' || NEW.post_id);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.notify_post_gift() from public, anon, authenticated;
drop trigger if exists notify_post_gift on public.post_gift_events;
create trigger notify_post_gift after insert on public.post_gift_events
  for each row execute function public.notify_post_gift();
