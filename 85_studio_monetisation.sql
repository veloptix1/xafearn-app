-- =====================================================================
-- XAFEARN — STUDIO DE MONÉTISATION : données réelles pour l'interface
-- Lit (sans rien modifier) : revenus monétisation, affiliation Market, parrainage, ventes, conditions.
-- À lancer après 84. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.monet_studio_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v jsonb;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  perform public.monet_revenue_sync();
  v := jsonb_build_object('success', true);

  -- Statut et conditions (même calcul que la page Monétisation)
  v := v || jsonb_build_object('status', coalesce((select status from public.monet_accounts where user_id = uid), 'none'),
                               'invites', (select count(*) from public.profiles where referred_by = uid));

  -- Sources de revenus
  v := v || jsonb_build_object('sources', jsonb_build_array(
    jsonb_build_object('code', 'monetisation', 'nom', 'Revenus de monétisation',
      'disponible', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'available'), 0),
      'en_attente', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'pending'), 0),
      'paye', coalesce((select sum(amount) from public.monet_revenue_entries where user_id = uid and status = 'paid'), 0)),
    jsonb_build_object('code', 'affiliation', 'nom', 'Affiliation Market (ventes avec ton lien)',
      'disponible', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'released'), 0),
      'en_attente', coalesce((select sum(affiliate_amount) from public.market_orders where affiliate_id = uid and status = 'held'), 0),
      'paye', 0),
    jsonb_build_object('code', 'parrainage', 'nom', 'Parrainage (lecture seule, séparé)',
      'disponible', coalesce((select sum(amount) from public.transactions where user_id = uid and type in ('referral_l1','referral_l2','referral_l3','palier_gold')), 0),
      'en_attente', 0, 'paye', 0)
  ));

  -- Courbe des 30 derniers jours
  v := v || jsonb_build_object('serie', coalesce((
    select jsonb_agg(jsonb_build_object('jour', to_char(d.jour, 'DD/MM'),
      'monetisation', coalesce(m.s, 0), 'affiliation', coalesce(a.s, 0), 'parrainage', coalesce(r.s, 0)) order by d.jour)
    from generate_series(current_date - 29, current_date, interval '1 day') d(jour)
    left join (select created_at::date j, sum(amount) s from public.monet_revenue_entries where user_id = uid group by 1) m on m.j = d.jour::date
    left join (select released_at::date j, sum(affiliate_amount) s from public.market_orders where affiliate_id = uid and status = 'released' group by 1) a on a.j = d.jour::date
    left join (select created_at::date j, sum(amount) s from public.transactions where user_id = uid and type in ('referral_l1','referral_l2','referral_l3','palier_gold') group by 1) r on r.j = d.jour::date
  ), '[]'::jsonb));

  -- Dernières ventes réalisées avec ton lien
  v := v || jsonb_build_object('ventes', coalesce((
    select jsonb_agg(x) from (
      select jsonb_build_object('date', o.created_at, 'article', coalesce(l.title, 'Article'), 'prix', o.price,
                                'ton_gain', o.affiliate_amount, 'statut', o.status) as x
      from public.market_orders o left join public.market_listings l on l.id = o.listing_id
      where o.affiliate_id = uid order by o.created_at desc limit 20
    ) s), '[]'::jsonb));

  -- Règles et progression (même calcul que la page Conditions)
  v := v || jsonb_build_object('conditions', (public.monet_build(uid)) -> 'conditions',
                               'monetize_min_invites', (public.monet_build(uid)) -> 'monetize_min_invites');
  return v;
end;
$$;

revoke all on function public.monet_studio_me() from public, anon;
grant execute on function public.monet_studio_me() to authenticated;
