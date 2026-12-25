-- =====================================================================
-- XAFEARN — DEMANDES DE MONÉTISATION EN ATTENTE (liste pour l'admin)
-- À lancer après 83. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.admin_monet_pending()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(x order by x ->> 'demande_le')
    from (
      select jsonb_build_object(
        'user_id', a.user_id,
        'nom', coalesce(nullif(p.full_name, ''), 'Membre'),
        'telephone', p.phone,
        'invites', (select count(*) from public.profiles c where c.referred_by = a.user_id),
        'demande_le', a.decided_at
      ) as x
      from public.monet_accounts a left join public.profiles p on p.id = a.user_id
      where a.status = 'pending'
    ) s), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_monet_pending() from public, anon;
grant execute on function public.admin_monet_pending() to authenticated;
