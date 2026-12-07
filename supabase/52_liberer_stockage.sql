-- =====================================================================
-- XAFEARN — LIBÉRER LE STOCKAGE : liste des preuves refusées à supprimer
-- Les fichiers sont supprimés par l'API de stockage (depuis l'app), puis les lignes sont retirées.
-- À lancer après 47. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.admin_storage_candidates(p_days integer default 2)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'path', split_part(s.proof_video_url, '/proof-videos/', 2)))
    from public.ad_submissions s
    where s.status = 'rejected'
      and s.created_at < now() - make_interval(days => greatest(coalesce(p_days, 2), 0))
      and position('/proof-videos/' in coalesce(s.proof_video_url, '')) > 0
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_storage_candidates(integer) from public, anon;
grant execute on function public.admin_storage_candidates(integer) to authenticated;
