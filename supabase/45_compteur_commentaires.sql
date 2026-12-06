-- =====================================================================
-- XAFEARN — COMPTEUR DE COMMENTAIRES SUR LES PUBLICATIONS
-- Ajoute posts.comments_count (manquant) et le tient à jour à chaque commentaire ajouté ou supprimé.
-- À lancer après 44. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.posts add column if not exists comments_count integer not null default 0;

-- Reprise des totaux existants
update public.posts p set comments_count = (select count(*) from public.post_comments c where c.post_id = p.id);

create or replace function public.post_comments_counter()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    update public.posts set comments_count = comments_count + 1 where id = NEW.post_id;
  elsif TG_OP = 'DELETE' then
    update public.posts set comments_count = greatest(comments_count - 1, 0) where id = OLD.post_id;
  end if;
  return null;
end;
$$;
revoke all on function public.post_comments_counter() from public, anon, authenticated;

drop trigger if exists post_comments_counter on public.post_comments;
create trigger post_comments_counter after insert or delete on public.post_comments
  for each row execute function public.post_comments_counter();

-- Contrôle : doit afficher 8 colonnes sur 8 pour les champs du fil
select count(*) as colonnes_ok from information_schema.columns
where table_schema = 'public' and table_name = 'posts'
  and column_name in ('likes_count','comments_count','total_coins_received','category','content_type','image_url','text_content','created_at');
