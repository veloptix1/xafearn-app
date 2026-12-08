-- =====================================================================
-- XAFEARN — PLAN DE PARRAINAGE LU PAR L'APP (montants fixes)
-- Lecture seule : prix d'activation et montants par niveau, pour l'affichage.
-- À lancer après 56. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.get_referral_plan()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'price', coalesce((select value::numeric from public.app_settings where key = 'activation_price'), 2200),
    'l1', coalesce((select value::numeric from public.app_settings where key = 'referral_l1_fcfa'), 800),
    'l2', coalesce((select value::numeric from public.app_settings where key = 'referral_l2_fcfa'), 500),
    'l3', coalesce((select value::numeric from public.app_settings where key = 'referral_l3_fcfa'), 200),
    'pending', coalesce((select value::numeric from public.app_settings where key = 'referral_pending_fcfa'), 800));
$$;
revoke all on function public.get_referral_plan() from public, anon;
grant execute on function public.get_referral_plan() to authenticated;
