-- =====================================================================
-- XAFEARN — Bonus parrainage gratuit : RÉSERVÉ AUX MEMBRES PREMIUM
-- À exécuter dans Supabase > SQL Editor (tout le fichier d'un coup), APRÈS 08. Sans risque.
--
-- La page affiche « Réservé aux membres Premium » aux autres. Ce fichier applique AUSSI la règle côté serveur
-- (sinon quelqu'un pourrait contourner la page) :
--   • la lecture du solde indique « is_premium » et interdit le retrait aux comptes non Premium ;
--   • toute demande de retrait de bonus d'un compte non Premium est refusée par la base.
-- Les gains continuent d'être enregistrés pour tout le monde : un parrain qui devient Premium retrouve son solde.
-- =====================================================================

-- 1) Libération des gains arrivés à échéance (identique à 08 ; redéfinie ici pour que ce fichier soit autonome)
create or replace function public.release_due_bonus_earnings(p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update public.bonus_earnings
     set status = 'available'
   where status = 'pending' and available_at is not null and available_at <= now()
     and (p_user_id is null or referrer_id = p_user_id);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.release_due_bonus_earnings(uuid) from public, anon, authenticated;

-- 2) Lecture du solde : Premium obligatoire pour retirer
create or replace function public.check_bonus_conditions__inner(p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $function$
declare
  v_min_withdrawal numeric;
  v_required_tasks int;
  v_required_refs int;
  v_available_earnings numeric;
  v_tasks_done int;
  v_active_refs int;
  v_premium boolean := coalesce((select p.is_premium from profiles p where p.id = p_user_id), false);
  v_can_withdraw boolean := true;
begin
  perform public.release_due_bonus_earnings(p_user_id);

  select value::numeric into v_min_withdrawal from app_settings where key = 'bonus_min_withdrawal';
  select value::int into v_required_tasks from app_settings where key = 'bonus_required_tasks';
  select value::int into v_required_refs from app_settings where key = 'bonus_required_active_refs';

  select coalesce(sum(amount), 0) into v_available_earnings
    from bonus_earnings where referrer_id = p_user_id and status = 'available';

  select count(*) into v_tasks_done from task_submissions
    where user_id = p_user_id and status = 'approved';

  select count(distinct p.id) into v_active_refs
    from profiles p
    join user_presence up on up.user_id = p.id
    where p.referred_by = p_user_id and up.last_seen > now() - interval '7 days';

  if not v_premium then v_can_withdraw := false; end if;
  if v_available_earnings < v_min_withdrawal then v_can_withdraw := false; end if;
  if v_tasks_done < v_required_tasks then v_can_withdraw := false; end if;
  if v_active_refs < v_required_refs then v_can_withdraw := false; end if;
  if (select phone from profiles where id = p_user_id) is null then v_can_withdraw := false; end if;

  return jsonb_build_object(
    'is_premium', v_premium,
    'can_withdraw', v_can_withdraw,
    'available_earnings', v_available_earnings,
    'min_withdrawal', v_min_withdrawal,
    'tasks_done', v_tasks_done,
    'required_tasks', v_required_tasks,
    'active_refs', v_active_refs,
    'required_refs', v_required_refs,
    'phone_set', (select phone is not null from profiles where id = p_user_id),
    'email_verified', true
  );
end;
$function$;
revoke all on function public.check_bonus_conditions__inner(uuid) from public, anon, authenticated;

-- 3) Demande de retrait de bonus : refusée pour un compte non Premium (on ajoute le contrôle dans la fonction publique)
do $$
declare
  r      record;
  v_def  text;
  v_new  text;
  v_chk  constant text := E'if not coalesce((select p.is_premium from public.profiles p where p.id = p_user_id), false) then\n    raise exception ''Le bonus parrainage est réservé aux membres Premium.'' using errcode = ''XA001'';\n  end if;\n  ';
begin
  for r in select p.oid from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('process_bonus_withdrawal', 'request_bonus_withdrawal')
             and pg_get_functiondef(p.oid) ~ '(return|perform) public\.(process|request)_bonus_withdrawal__inner\('
  loop
    v_def := pg_get_functiondef(r.oid);
    if position('réservé aux membres Premium' in v_def) = 0 then
      v_new := regexp_replace(v_def, '(return|perform) (public\.(process|request)_bonus_withdrawal__inner\()', v_chk || '\1 \2');
      execute v_new;
      raise notice 'Contrôle Premium ajouté à %', r.oid::regprocedure;
    end if;
  end loop;
end $$;

-- 4) Filet de sécurité : si les retraits de bonus sont enregistrés dans une table dédiée, elle refuse aussi les non Premium
create or replace function public.bonus_premium_trg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select p.is_premium from public.profiles p where p.id = NEW.user_id), false) then
    raise exception 'Le bonus parrainage est réservé aux membres Premium.' using errcode = 'XA001';
  end if;
  return NEW;
end;
$$;
revoke all on function public.bonus_premium_trg() from public, anon, authenticated;
do $$
begin
  if to_regclass('public.bonus_withdrawals') is not null then
    execute 'drop trigger if exists bonus_premium on public.bonus_withdrawals';
    execute 'create trigger bonus_premium before insert on public.bonus_withdrawals for each row execute function public.bonus_premium_trg()';
    raise notice 'Contrôle Premium activé sur bonus_withdrawals';
  end if;
end $$;
