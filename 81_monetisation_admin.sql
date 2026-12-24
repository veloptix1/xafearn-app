-- =====================================================================
-- XAFEARN — MONÉTISATION DIRECTE POUR LES ADMINS (sans remplir les conditions)
-- Une demande faite par un admin est acceptée immédiatement. Les membres restent soumis aux conditions.
-- À lancer après 80. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create or replace function public.monet_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  return public.monet_build(auth.uid()) || jsonb_build_object('success', true, 'is_admin', public.is_admin());
end;
$$;

create or replace function public.monet_request()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v jsonb; manquantes integer;
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  -- Admin : accès direct, sans conditions
  if public.is_admin() then
    insert into public.monet_accounts (user_id, status, note, decided_at) values (auth.uid(), 'approved', 'Admin', now())
    on conflict (user_id) do update set status = 'approved', note = 'Admin', decided_at = now();
    return jsonb_build_object('success', true, 'direct', true);
  end if;
  v := public.monet_build(auth.uid());
  select count(*) into manquantes
  from jsonb_array_elements(v -> 'conditions') c, jsonb_array_elements(c -> 'rules') r
  where (r ->> 'ok')::boolean = false;
  if manquantes > 0 then
    return jsonb_build_object('success', false, 'error', 'Il reste ' || manquantes || ' règle(s) à remplir.');
  end if;
  insert into public.monet_accounts (user_id, status) values (auth.uid(), 'pending')
  on conflict (user_id) do update set status = case when public.monet_accounts.status = 'approved' then 'approved' else 'pending' end;
  return jsonb_build_object('success', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['monet_me()', 'monet_request()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
