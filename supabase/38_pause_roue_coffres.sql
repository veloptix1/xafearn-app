-- =====================================================================
-- XAFEARN — MISE EN PAUSE DE LA ROUE ET DES COFFRES (contrôlée par l'admin)
-- Les fonctions existantes sont conservées : elles sont renommées « __core » et une
-- fonction de même nom, qui vérifie l'interrupteur avant d'appeler l'ancienne, prend leur place.
-- Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- Interrupteurs (la roue est désactivée par défaut, comme demandé ; les coffres sont remplacés par les cagnottes)
insert into public.economy_settings (key, value) values
  ('roue', '{"enabled": false}'),
  ('coffres', '{"enabled": false}')
on conflict (key) do nothing;

create or replace function public.econ_enabled(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = p_key), true);
$$;
revoke all on function public.econ_enabled(text) from public, anon, authenticated;
grant execute on function public.econ_enabled(text) to authenticated;

-- Enveloppe une fonction existante avec son interrupteur
create or replace function public.econ_wrap(p_fn text, p_key text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r record; ia text; res text; names text; core text := p_fn || '__core'; body text; n integer := 0; kind text;
begin
  for r in select p.oid, pg_get_function_identity_arguments(p.oid) as ia, pg_get_function_result(p.oid) as res
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = p_fn loop
    ia := r.ia; res := r.res; n := n + 1;
    names := (select coalesce(string_agg(split_part(trim(x), ' ', 1), ', '), '') from unnest(string_to_array(nullif(ia, ''), ',')) x);
    kind := case when res = 'jsonb' then 'jsonb' when res = 'void' then 'void' else 'autre' end;

    -- renommer l'ancienne fonction (une seule fois) et lui retirer tout accès direct
    if not exists (select 1 from pg_proc where proname = core and pronamespace = 'public'::regnamespace
                   and pg_get_function_identity_arguments(oid) = ia) then
      execute format('alter function public.%s(%s) rename to %I', p_fn, ia, core);
    end if;
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated', core, ia);

    body := case kind
      when 'jsonb' then format('begin if not public.econ_enabled(%L) then return jsonb_build_object(''success'', false, ''error'', ''Cette fonctionnalité est suspendue pour le moment.''); end if; return public.%I(%s); end',
                               p_key, core, names)
      when 'void' then format('begin if not public.econ_enabled(%L) then raise exception ''Cette fonctionnalité est suspendue pour le moment.''; end if; perform public.%I(%s); end',
                               p_key, core, names)
      else format('begin if not public.econ_enabled(%L) then raise exception ''Cette fonctionnalité est suspendue pour le moment.''; end if; return public.%I(%s); end',
                  p_key, core, names)
    end case;

    execute format('create or replace function public.%I(%s) returns %s language plpgsql security definer set search_path = public as $w$ %s $w$',
                   p_fn, ia, res, body);
    execute format('revoke all on function public.%I(%s) from public, anon', p_fn, ia);
    execute format('grant execute on function public.%I(%s) to authenticated', p_fn, ia);
  end loop;
  return n;
end;
$$;
revoke all on function public.econ_wrap(text, text) from public, anon, authenticated;

-- Application : roue et coffres
select public.econ_wrap('spin_wheel', 'roue');
select public.econ_wrap('can_spin_wheel', 'roue');
select public.econ_wrap('claim_treasure', 'coffres');

-- L'admin peut activer ou mettre en pause la roue et les coffres depuis Admin > Économie
create or replace function public.admin_economy_save(p_key text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p_key not in ('formations','market','cagnotte','roue','coffres') then
    return jsonb_build_object('success', false, 'error', 'Module inconnu.'); end if;
  insert into public.economy_settings (key, value) values (p_key, p) on conflict (key) do update set value = public.economy_settings.value || excluded.value, updated_at = now();
  perform public.control_log('economie_reglages', null, jsonb_build_object('module', p_key));
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_economy_save(text, jsonb) from public, anon;
grant execute on function public.admin_economy_save(text, jsonb) to authenticated;
