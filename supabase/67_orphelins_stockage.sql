-- =====================================================================
-- XAFEARN — FICHIERS ORPHELINS DE PREUVES (stockage)
-- Liste les vidéos de « proof-videos » qu'aucune preuve n'utilise, par lots de 500.
-- Garde-fous : jamais une preuve validée ou encore utilisée ; jamais un fichier de moins d'une heure.
-- Suppression faite ensuite par l'app (API de stockage). À lancer après 66. Rejouable.
-- =====================================================================

create or replace function public.admin_storage_orphans()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, storage
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(x.name)
    from (
      select o.name
      from storage.objects o
      where o.bucket_id = 'proof-videos'
        and o.created_at < now() - interval '1 hour'
        and not exists (
          select 1 from public.ad_submissions s
          where split_part(coalesce(s.proof_video_url, ''), '/proof-videos/', 2) = o.name)
        and not exists (
          select 1 from public.task_submissions t
          where position(o.name in coalesce(t.proof_screenshot_url, '')) > 0)
      limit 500
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_storage_orphans() from public, anon;
grant execute on function public.admin_storage_orphans() to authenticated;
