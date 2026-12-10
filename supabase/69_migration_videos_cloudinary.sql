-- =====================================================================
-- XAFEARN — MIGRATION DES VIDÉOS DU RÉSEAU : SUPABASE -> CLOUDINARY
-- Les publications sont conservées : seul le lien de la vidéo change, puis l'ancien fichier est supprimé.
-- À lancer après 68. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- Liste un lot de vidéos encore hébergées sur Supabase (hors celles déjà en échec dans cette session)
create or replace function public.admin_video_migration_batch(p_limit integer default 5, p_exclude uuid[] default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object(
        'id', p.id,
        'url', p.image_url,
        'path', split_part(p.image_url, '/campaign-images/', 2)) as x
      from public.posts p
      where p.content_type = 'video'
        and p.image_url like '%/storage/v1/object/public/campaign-images/post-%'
        and not (p.id = any(coalesce(p_exclude, '{}')))
      order by p.created_at
      limit greatest(coalesce(p_limit, 5), 1)
    ) s
  ), '[]'::jsonb);
end;
$$;

-- Enregistre le nouveau lien Cloudinary (seulement si c'est bien un lien Cloudinary)
create or replace function public.admin_video_migration_save(p_id uuid, p_url text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p_url is null or p_url not like 'https://res.cloudinary.com/%' then
    return jsonb_build_object('success', false, 'error', 'Lien Cloudinary invalide.'); end if;
  update public.posts set image_url = p_url where id = p_id and content_type = 'video';
  if not found then return jsonb_build_object('success', false, 'error', 'Publication introuvable.'); end if;
  return jsonb_build_object('success', true);
end;
$$;

-- Les admins peuvent supprimer seulement les anciennes vidéos de publications (préfixe post-)
drop policy if exists "admin_supprime_videos_reseau_migrees" on storage.objects;
create policy "admin_supprime_videos_reseau_migrees" on storage.objects
  for delete to authenticated
  using (bucket_id = 'campaign-images' and name like 'post-%' and public.is_admin());

do $$
declare f text;
begin
  foreach f in array array['admin_video_migration_batch(integer,uuid[])', 'admin_video_migration_save(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
