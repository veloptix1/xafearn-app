-- =====================================================================
-- XAFEARN — FICHE MEMBRE COMPLÈTE, SOLDE MODIFIABLE, PAIEMENTS MONEYFUSION À VALIDER
-- À lancer après 76. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- Détail d'un membre : invités, Premium, paliers Gold, solde
create or replace function public.admin_user_detail(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_prem integer; v_total integer; v_profile record;
begin
  perform public.control_assert_admin();
  select full_name, phone, balance, is_premium, referral_code into v_profile from public.profiles where id = p_user;
  select count(*), count(*) filter (where coalesce(is_premium, false))
    into v_total, v_prem
  from public.profiles where referred_by = p_user;

  return jsonb_build_object(
    'nom', coalesce(v_profile.full_name, ''),
    'telephone', coalesce(v_profile.phone, ''),
    'solde', coalesce(v_profile.balance, 0),
    'premium', coalesce(v_profile.is_premium, false),
    'code_parrain', coalesce(v_profile.referral_code, ''),
    'invites_total', coalesce(v_total, 0),
    'invites_premium', coalesce(v_prem, 0),
    'invites', coalesce((
      select jsonb_agg(x order by x->>'inscrit_le' desc)
      from (
        select jsonb_build_object('nom', coalesce(nullif(full_name, ''), 'Membre'),
                                  'premium', coalesce(is_premium, false),
                                  'inscrit_le', created_at) as x
        from public.profiles where referred_by = p_user
        order by created_at desc limit 50
      ) s), '[]'::jsonb),
    'paliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'num', t.num, 'nom', t.name, 'seuil', t.threshold, 'gain', t.reward,
        'atteint', coalesce(v_prem, 0) >= t.threshold,
        'recupere', exists (select 1 from public.transactions tr
                            where tr.user_id = p_user and tr.type = 'palier_gold'
                              and tr.description like 'Palier ' || t.name || '%'))
        order by t.num)
      from public.gold_tiers t), '[]'::jsonb)
  );
end;
$$;

-- Modifier le solde d'un membre (la différence est tracée)
create or replace function public.admin_set_balance(p_user uuid, p_amount numeric, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_old numeric; v_delta numeric;
begin
  perform public.control_assert_admin();
  if p_amount is null or p_amount < 0 then return jsonb_build_object('success', false, 'error', 'Solde invalide.'); end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then return jsonb_build_object('success', false, 'error', 'Indique la raison de la modification.'); end if;
  select coalesce(balance, 0) into v_old from public.profiles where id = p_user for update;
  v_delta := p_amount - v_old;
  update public.profiles set balance = p_amount where id = p_user;
  if v_delta <> 0 then
    insert into public.transactions (user_id, amount, type, description)
    values (p_user, v_delta, 'ajustement_admin', 'Ajustement admin : ' || trim(p_reason));
  end if;
  perform public.control_log('solde_modifie', array[p_user], jsonb_build_object('ancien', v_old, 'nouveau', p_amount, 'raison', trim(p_reason)));
  return jsonb_build_object('success', true, 'ancien', v_old, 'nouveau', p_amount);
end;
$$;

-- Paiements MoneyFusion : liste pour l'admin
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
      where p_status = 'all' or m.status = p_status
      order by m.created_at desc limit 200
    ) s), '[]'::jsonb);
end;
$$;

-- Confirmer à la main un paiement MoneyFusion en attente (après vérification dans MoneyFusion)
create or replace function public.admin_mf_confirm(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare m record; res jsonb;
begin
  perform public.control_assert_admin();
  select * into m from public.mf_payments where id = p_id;
  if not found then return jsonb_build_object('success', false, 'error', 'Paiement introuvable.'); end if;
  if m.token is null then return jsonb_build_object('success', false, 'error', 'Paiement sans référence.'); end if;
  res := public.mf_mark_paid(m.token, m.amount);
  perform public.control_log('mf_confirme_admin', array[m.user_id], jsonb_build_object('montant', m.amount, 'type', m.kind));
  return res;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_user_detail(uuid)', 'admin_set_balance(uuid,numeric,text)', 'admin_mf_list(text)', 'admin_mf_confirm(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
