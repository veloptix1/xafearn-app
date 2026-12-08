-- =====================================================================
-- XAFEARN — APERÇU ADMIN : montants fixes (800 / 500 / 200), plus de pourcentage
-- Corrige l'aperçu affiché dans Admin > Activations. Lit les réglages referral_l1/l2/l3_fcfa.
-- Un niveau ne reçoit que si la chaîne au-dessus est Premium (même règle que l'activation).
-- À lancer après 58. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.admin_activation_preview(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_price numeric; a1 numeric; a2 numeric; a3 numeric;
  l1 uuid; l2 uuid; l3 uuid;
  p1 boolean; p2 boolean; p3 boolean;
  n1 text; n2 text; n3 text;
begin
  perform public.control_assert_admin();
  select coalesce((select value::numeric from public.app_settings where key = 'activation_price'), 2200) into v_price;
  select coalesce((select value::numeric from public.app_settings where key = 'referral_l1_fcfa'), 800),
         coalesce((select value::numeric from public.app_settings where key = 'referral_l2_fcfa'), 500),
         coalesce((select value::numeric from public.app_settings where key = 'referral_l3_fcfa'), 200)
    into a1, a2, a3;

  select referred_by into l1 from public.profiles where id = p_user;
  if l1 is not null then select referred_by into l2 from public.profiles where id = l1; end if;
  if l2 is not null then select referred_by into l3 from public.profiles where id = l2; end if;

  select coalesce(nullif(full_name, ''), 'Membre'), coalesce(is_premium, false) into n1, p1 from public.profiles where id = l1;
  select coalesce(nullif(full_name, ''), 'Membre'), coalesce(is_premium, false) into n2, p2 from public.profiles where id = l2;
  select coalesce(nullif(full_name, ''), 'Membre'), coalesce(is_premium, false) into n3, p3 from public.profiles where id = l3;

  return jsonb_build_object(
    'prix', v_price,
    'deja_premium', (select coalesce(is_premium, false) from public.profiles where id = p_user),
    'parrains', jsonb_build_array(
      jsonb_build_object('niveau', 1, 'parrain', coalesce(n1, 'Aucun parrain'), 'premium', coalesce(p1, false),
        'montant', case when coalesce(p1, false) then a1 else 0 end, 'recevra', coalesce(p1, false) and l1 is not null),
      jsonb_build_object('niveau', 2, 'parrain', coalesce(n2, 'Aucun parrain'), 'premium', coalesce(p2, false),
        'montant', case when coalesce(p1, false) and coalesce(p2, false) then a2 else 0 end, 'recevra', coalesce(p1, false) and coalesce(p2, false) and l2 is not null),
      jsonb_build_object('niveau', 3, 'parrain', coalesce(n3, 'Aucun parrain'), 'premium', coalesce(p3, false),
        'montant', case when coalesce(p1, false) and coalesce(p2, false) and coalesce(p3, false) then a3 else 0 end, 'recevra', coalesce(p1, false) and coalesce(p2, false) and coalesce(p3, false) and l3 is not null)
    ));
end;
$$;

revoke all on function public.admin_activation_preview(uuid) from public, anon;
grant execute on function public.admin_activation_preview(uuid) to authenticated;
