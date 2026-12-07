-- =====================================================================
-- XAFEARN — VALIDATION ADMIN DES ACTIVATIONS PREMIUM
-- Le membre envoie une demande ; l'admin voit qui sera crédité (parrain niveau 1, 2, 3) et valide ou refuse.
-- À la validation : même calcul que activate_premium_account_inner (50 / 25 / 10), inchangé.
-- À lancer après 43. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create table if not exists public.premium_activation_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  amount_fcfa numeric not null,
  status      text not null default 'pending' check (status in ('pending', 'validated', 'rejected')),
  reject_reason text,
  decided_by  uuid,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists premium_req_one_pending on public.premium_activation_requests (user_id) where status = 'pending';
alter table public.premium_activation_requests enable row level security;
drop policy if exists "premium_req_select" on public.premium_activation_requests;
create policy "premium_req_select" on public.premium_activation_requests for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.premium_activation_requests from anon, authenticated;

-- Le membre demande l'activation (contrôle du solde, rien n'est débité ici)
create or replace function public.request_premium_activation()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_price numeric; v_bal numeric; v_prem boolean; v_id uuid;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  select coalesce(is_premium, false), coalesce(balance, 0) into v_prem, v_bal from public.profiles where id = uid;
  if v_prem then return jsonb_build_object('success', false, 'error', 'Ton compte est déjà Premium.'); end if;
  select value::numeric into v_price from public.app_settings where key = 'activation_price';
  if v_bal < v_price then return jsonb_build_object('success', false, 'error', 'Solde insuffisant. Il faut ' || v_price || ' FCFA.'); end if;
  if exists (select 1 from public.premium_activation_requests where user_id = uid and status = 'pending') then
    return jsonb_build_object('success', true, 'status', 'pending', 'message', 'Ta demande est déjà en attente de validation.');
  end if;
  insert into public.premium_activation_requests (user_id, amount_fcfa) values (uid, v_price) returning id into v_id;
  perform public.market_notify_admins('Demande d''activation Premium', 'Un membre demande son activation (' || v_price || ' FCFA). Vérifie et valide.', '/dashboard/admin/activations');
  return jsonb_build_object('success', true, 'status', 'pending', 'message', 'Demande envoyée. Ton compte sera activé dès la validation de l''équipe.');
end;
$$;

-- Ce qui sera crédité aux parrains lors de la validation (aperçu, rien n'est versé)
create or replace function public.admin_activation_preview(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_price numeric; l1 uuid; l2 uuid; l3 uuid; result jsonb;
begin
  perform public.control_assert_admin();
  select value::numeric into v_price from public.app_settings where key = 'activation_price';
  select referred_by into l1 from public.profiles where id = p_user;
  if l1 is not null then select referred_by into l2 from public.profiles where id = l1; end if;
  if l2 is not null then select referred_by into l3 from public.profiles where id = l2; end if;
  result := (
    select coalesce(jsonb_agg(jsonb_build_object(
        'niveau', lvl, 'parrain', coalesce(nullif(p.full_name, ''), 'Membre'), 'premium', coalesce(p.is_premium, false),
        'montant', case when coalesce(p.is_premium, false) then round(v_price * pct) else 0 end,
        'recevra', coalesce(p.is_premium, false))), '[]'::jsonb)
    from (values (1, l1, 0.50), (2, l2, 0.25), (3, l3, 0.10)) v(lvl, pid, pct)
    join public.profiles p on p.id = v.pid);
  return jsonb_build_object('prix', v_price, 'parrains', result,
    'deja_premium', (select coalesce(is_premium, false) from public.profiles where id = p_user));
end;
$$;

-- Liste des demandes en attente, avec l'aperçu des versements
create or replace function public.admin_list_premium_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'user_id', r.user_id, 'amount', r.amount_fcfa, 'created_at', r.created_at,
      'user_name', coalesce(nullif(p.full_name, ''), 'Membre'), 'balance', coalesce(p.balance, 0),
      'preview', public.admin_activation_preview(r.user_id)) order by r.created_at)
    from public.premium_activation_requests r left join public.profiles p on p.id = r.user_id
    where r.status = 'pending'), '[]'::jsonb);
end;
$$;

-- Validation : même logique que l'activation existante (débit, commissions, fonds, bonus)
create or replace function public.admin_validate_premium_request(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record; res jsonb;
begin
  perform public.control_assert_admin();
  select * into r from public.premium_activation_requests where id = p_id for update;
  if not found or r.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  res := public.activate_premium_account_inner(r.user_id);
  if not coalesce((res ->> 'success')::boolean, false) then
    return jsonb_build_object('success', false, 'error', res ->> 'error'); end if;
  update public.premium_activation_requests set status = 'validated', decided_by = auth.uid(), decided_at = now() where id = p_id;
  perform public.control_log('activation_validee', array[r.user_id], jsonb_build_object('montant', r.amount_fcfa));
  return jsonb_build_object('success', true);
end;
$$;

-- Refus : le membre est prévenu, son solde n'est pas touché
create or replace function public.admin_reject_premium_request(p_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  perform public.control_assert_admin();
  select * into r from public.premium_activation_requests where id = p_id for update;
  if not found or r.status <> 'pending' then return jsonb_build_object('success', false, 'error', 'Demande introuvable ou déjà traitée.'); end if;
  update public.premium_activation_requests set status = 'rejected', reject_reason = left(nullif(trim(coalesce(p_reason, '')), ''), 300), decided_by = auth.uid(), decided_at = now() where id = p_id;
  insert into public.notifications (user_id, title, message, link)
  values (r.user_id, 'Activation non validée', 'Ta demande d''activation n''a pas été validée' || coalesce(' : ' || nullif(trim(coalesce(p_reason, '')), ''), '') || '.', '/dashboard/activation');
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['request_premium_activation()', 'admin_activation_preview(uuid)', 'admin_list_premium_requests()',
    'admin_validate_premium_request(uuid)', 'admin_reject_premium_request(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
