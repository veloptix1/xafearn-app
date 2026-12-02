-- =====================================================================
-- XAFEARN — NOTIFICATIONS POUR TOUTE L'APP
-- À exécuter dans Supabase > SQL Editor (tout le fichier d'un coup). Sans risque.
--
-- Chaque ligne ajoutée dans la table « notifications » déclenche la notification push (via le webhook, voir
-- docs/NOTIFICATIONS_PUSH.md). Ce fichier fait en sorte que PLUS D'ÉVÉNEMENTS créent une notification :
--   • retrait payé / rejeté           • preuve de tâche validée / rejetée
--   • campagne validée / rejetée      • nouvel abonné
--   • bonus de parrainage gagné       • compte Premium activé
--   (le minage et les machines sont déjà gérés par 15_machines_minage.sql)
-- Chaque déclencheur est installé séparément : si une table ou une colonne est différente chez toi, il est
-- ignoré avec un simple message et le reste continue.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 1) Changement de statut (retraits, preuves, campagnes) — générique
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.notify_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new text := lower(coalesce(to_jsonb(NEW) ->> 'status', ''));
  v_old text := lower(coalesce(to_jsonb(OLD) ->> 'status', ''));
  v_uid uuid := coalesce(nullif(to_jsonb(NEW) ->> 'user_id', '')::uuid, nullif(to_jsonb(NEW) ->> 'owner_id', '')::uuid, nullif(to_jsonb(NEW) ->> 'advertiser_id', '')::uuid);
  v_ok  boolean;
  v_ko  boolean;
  v_title text; v_msg text; v_link text;
begin
  if v_uid is null or v_new = v_old then return NEW; end if;
  v_ok := v_new in ('paid', 'approved', 'completed', 'validated', 'processed', 'success', 'active', 'accepted');
  v_ko := v_new in ('rejected', 'refused', 'declined', 'failed', 'cancelled', 'canceled');
  if not (v_ok or v_ko) then return NEW; end if;

  if TG_TABLE_NAME = 'withdrawals' then
    v_title := case when v_ok then 'Retrait payé ✅' else 'Retrait rejeté ❌' end;
    v_msg   := case when v_ok then 'Ton retrait a été traité. Vérifie ton compte mobile money.' else 'Ton retrait a été rejeté. Le montant est de retour sur ton solde si applicable.' end;
    v_link  := '/dashboard/historique';
  elsif TG_TABLE_NAME = 'task_submissions' then
    v_title := case when v_ok then 'Preuve validée ✅' else 'Preuve rejetée ❌' end;
    v_msg   := case when v_ok then 'Ta preuve a été validée : ta récompense est créditée.' else 'Ta preuve a été rejetée. Tu peux réessayer la tâche.' end;
    v_link  := '/dashboard/taches';
  elsif TG_TABLE_NAME = 'campaigns' then
    v_title := case when v_ok then 'Campagne validée ✅' else 'Campagne rejetée ❌' end;
    v_msg   := case when v_ok then 'Ta campagne a été validée et va être diffusée.' else 'Ta campagne a été rejetée. Consulte les détails dans ton espace annonceur.' end;
    v_link  := '/dashboard/annonces';
  else
    return NEW;
  end if;

  insert into public.notifications (user_id, title, message, link) values (v_uid, v_title, v_msg, v_link);
  return NEW;
exception when others then
  return NEW;   -- une notification ne doit jamais bloquer l'opération principale
end;
$$;
revoke all on function public.notify_status_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['withdrawals', 'task_submissions', 'campaigns'] loop
    begin
      execute format('drop trigger if exists notify_status_change on public.%I', t);
      execute format('create trigger notify_status_change after update on public.%I for each row execute function public.notify_status_change()', t);
    exception when others then
      raise notice 'Déclencheur ignoré pour % : %', t, sqlerrm;
    end;
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 2) Nouvel abonné
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.notify_new_follower()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_name text; v_user text;
begin
  select coalesce(nullif(to_jsonb(p) ->> 'full_name', ''), nullif(to_jsonb(p) ->> 'username', ''), 'Quelqu''un'),
         nullif(to_jsonb(p) ->> 'username', '')
    into v_name, v_user from public.profiles p where p.id = NEW.follower_id;
  insert into public.notifications (user_id, title, message, link)
  values (NEW.following_id, '👤 Nouvel abonné', coalesce(v_name, 'Quelqu''un') || ' s''est abonné à toi.',
          case when v_user is not null then '/u/' || v_user else '/dashboard/reseau' end);
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.notify_new_follower() from public, anon, authenticated;

do $$
begin
  drop trigger if exists notify_new_follower on public.follows;
  create trigger notify_new_follower after insert on public.follows for each row execute function public.notify_new_follower();
exception when others then
  raise notice 'Déclencheur « nouvel abonné » ignoré : %', sqlerrm;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 3) Bonus de parrainage gagné
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.notify_bonus_earned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, message, link)
  values (NEW.referrer_id, '🎉 Bonus parrainage', 'Tu as gagné ' || coalesce(NEW.amount::text, '') || ' FCFA grâce à un filleul.', '/dashboard/bonus');
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.notify_bonus_earned() from public, anon, authenticated;

do $$
begin
  drop trigger if exists notify_bonus_earned on public.bonus_earnings;
  create trigger notify_bonus_earned after insert on public.bonus_earnings for each row execute function public.notify_bonus_earned();
exception when others then
  raise notice 'Déclencheur « bonus parrainage » ignoré : %', sqlerrm;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 4) Compte Premium activé
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.notify_premium_activated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(NEW.is_premium, false) and not coalesce(OLD.is_premium, false) then
    insert into public.notifications (user_id, title, message, link)
    values (NEW.id, '⭐ Compte Premium activé', 'Bienvenue en Premium : tâches exclusives, bonus et parrainage débloqués.', '/dashboard');
  end if;
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.notify_premium_activated() from public, anon, authenticated;

do $$
begin
  drop trigger if exists notify_premium_activated on public.profiles;
  create trigger notify_premium_activated after update of is_premium on public.profiles
    for each row when (OLD.is_premium is distinct from NEW.is_premium) execute function public.notify_premium_activated();
exception when others then
  raise notice 'Déclencheur « Premium » ignoré : %', sqlerrm;
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 5) TEST : s'envoyer une notification (bouton « Tester les notifications » dans l'app)
--    + diagnostic : combien de téléphones sont enregistrés pour ce compte
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.send_test_notification()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); v_devices int; v_last timestamptz;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;

  -- anti-abus : une notification de test par minute
  select max(created_at) into v_last from public.notifications
   where user_id = uid and title = '🔔 Test de notification';
  if v_last is not null and v_last > now() - interval '1 minute' then
    return jsonb_build_object('success', false, 'error', 'Attends une minute avant un nouveau test.');
  end if;

  select count(*) into v_devices from public.device_tokens where user_id = uid;

  insert into public.notifications (user_id, title, message, link)
  values (uid, '🔔 Test de notification', 'Si tu lis ceci sur l''écran de verrouillage, les notifications fonctionnent !', '/dashboard/notifications');

  return jsonb_build_object('success', true, 'devices', v_devices);
end;
$$;
revoke all on function public.send_test_notification() from public, anon;
grant execute on function public.send_test_notification() to authenticated;
