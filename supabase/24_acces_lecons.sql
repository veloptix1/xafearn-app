-- =====================================================================
-- XAFEARN — ACCÈS AUX LEÇONS : une leçon n'est gratuite que si elle est marquée gratuite.
-- Avant : une leçon au prix vide ou à 0 était lue sans payer.
-- Supabase > SQL Editor > coller TOUT > Run. Rejouable.
-- =====================================================================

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
  -- le formateur et les admins voient tout
  if s.creator_id = p_uid or public.fm_is_admin() then return true; end if;
  -- formation non publiée : personne d'autre
  if not (s.is_published and s.moderation_status = 'approved') then return false; end if;
  -- gratuit SEULEMENT si la leçon est explicitement marquée gratuite
  if e.is_free is true then return true; end if;
  -- sinon : il faut l'avoir achetée
  return exists (select 1 from public.episode_unlocks u where u.user_id = p_uid and u.episode_id = e.id);
end;
$$;

-- Leçons payantes SANS prix valide : personne ne peut les lire ni les acheter tant que le formateur n'a pas fixé un prix.
-- Liste à consulter (ne modifie rien) :
--   select e.id, e.title, s.title as formation from public.episodes e join public.series s on s.id = e.series_id
--   where e.is_free is not true and coalesce(e.price_in_coins, 0) <= 0;
