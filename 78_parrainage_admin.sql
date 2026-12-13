-- =====================================================================
-- XAFEARN — PAIEMENTS EN ATTENTE SANS LES COMPTES DÉJÀ ACTIVÉS + SUIVI DU PARRAINAGE (admin)
-- À lancer après 77. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- 1) Liste des paiements : « En attente » ne montre plus les activations dont le compte est déjà Premium
create or replace function public.admin_mf_list(p_status text default 'all')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(x order by x->>'created_at' desc)
    from (
      select jsonb_build_object('id', m.id, 'nom', coalesce(nullif(p.full_name, ''), 'Membre'),
        'telephone', p.phone, 'montant', m.amount, 'type', m.kind, 'statut', m.status,
        'created_at', m.created_at, 'paid_at', m.paid_at,
        'reference', right(coalesce(m.token, ''), 6)) as x
      from public.mf_payments m left join public.profiles p on p.id = m.user_id
      where (p_status = 'all' or m.status = p_status)
        and not (p_status = 'pending' and m.kind = 'activation' and coalesce(p.is_premium, false))
      order by m.created_at desc limit 200
    ) s), '[]'::jsonb);
end;
$$;

-- 2) Suivi du parrainage : qui a invité qui, combien sont Premium, progression vers le prochain palier
create or replace function public.admin_parrainage_overview(p_search text default '')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((
    select jsonb_agg(x order by (x->>'invites_total')::int desc, x->>'nom')
    from (
      select jsonb_build_object(
        'id', p.id,
        'nom', coalesce(nullif(p.full_name, ''), 'Membre'),
        'code', coalesce(p.referral_code, ''),
        'premium', coalesce(p.is_premium, false),
        'parraine_par', coalesce(par.full_name, ''),
        'invites_total', (select count(*) from public.profiles c where c.referred_by = p.id),
        'invites_premium', (select count(*) from public.profiles c where c.referred_by = p.id and coalesce(c.is_premium, false)),
        'prochain_palier', (select t.name from public.gold_tiers t
                             where t.threshold > (select count(*) from public.profiles c where c.referred_by = p.id and coalesce(c.is_premium, false))
                             order by t.threshold limit 1),
        'reste_pour_palier', (select t.threshold - (select count(*) from public.profiles c where c.referred_by = p.id and coalesce(c.is_premium, false))
                               from public.gold_tiers t
                               where t.threshold > (select count(*) from public.profiles c where c.referred_by = p.id and coalesce(c.is_premium, false))
                               order by t.threshold limit 1)
      ) as x
      from public.profiles p
      left join public.profiles par on par.id = p.referred_by
      where (p_search = ''
             or p.full_name ilike '%' || p_search || '%'
             or coalesce(p.referral_code, '') ilike '%' || p_search || '%')
        and (exists (select 1 from public.profiles c where c.referred_by = p.id) or p.referred_by is not null)
      limit 300
    ) s), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_mf_list(text)', 'admin_parrainage_overview(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
