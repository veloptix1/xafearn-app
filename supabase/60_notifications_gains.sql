-- =====================================================================
-- XAFEARN — NOTIFICATIONS EXACTES : une notification par gain réel, plus aucune notification trompeuse
-- 1) Chaque gain enregistré (parrainage niveau 1/2/3, retrait refusé et remboursé) notifie le membre avec le montant exact.
-- 2) L'ancien bonus de 50 F par invité ne notifie plus.
-- 3) « Nouvelle version disponible » n'est plus envoyée à tous les comptes (la mise à jour obligatoire reste).
-- 4) Nettoyage des anciennes notifications trompeuses.
-- À lancer après 59. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

-- 1) Notification automatique pour chaque gain réel
create or replace function public.notify_gain()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_title text; v_msg text;
begin
  if NEW.type = 'referral_l1' then
    v_title := 'Parrainage niveau 1'; v_msg := '+' || to_char(NEW.amount, 'FM999G999G990') || ' FCFA : un filleul direct a activé son Premium.';
  elsif NEW.type = 'referral_l2' then
    v_title := 'Parrainage niveau 2'; v_msg := '+' || to_char(NEW.amount, 'FM999G999G990') || ' FCFA : un filleul de ton filleul a activé son Premium.';
  elsif NEW.type = 'referral_l3' then
    v_title := 'Parrainage niveau 3'; v_msg := '+' || to_char(NEW.amount, 'FM999G999G990') || ' FCFA : un membre du troisième niveau a activé son Premium.';
  elsif NEW.type = 'retrait_rembourse' then
    v_title := 'Retrait non validé'; v_msg := to_char(NEW.amount, 'FM999G999G990') || ' FCFA ont été rendus à ton solde.';
  else
    return NEW;
  end if;
  insert into public.notifications (user_id, title, message, link)
  values (NEW.user_id, v_title, v_msg, '/dashboard/mon-lien');
  return NEW;
exception when others then
  return NEW;
end;
$$;
revoke all on function public.notify_gain() from public, anon, authenticated;
drop trigger if exists notify_gain on public.transactions;
create trigger notify_gain after insert on public.transactions
  for each row execute function public.notify_gain();

-- 2) L'ancien bonus de 50 F par invité ne notifie plus (plus de trigger sur bonus_earnings)
drop trigger if exists notify_bonus_earned on public.bonus_earnings;

-- 3) Filtre : les notifications « nouvelle version » facultatives ne partent plus à tout le monde
create or replace function public.filter_misleading_notifications()
returns trigger
language plpgsql
as $$
begin
  if NEW.title in ('🎉 Bonus parrainage', '⬆️ Nouvelle version disponible') then
    return null;
  end if;
  return NEW;
end;
$$;
drop trigger if exists filter_misleading_notifications on public.notifications;
create trigger filter_misleading_notifications before insert on public.notifications
  for each row execute function public.filter_misleading_notifications();

-- 4) Nettoyage des anciennes notifications trompeuses
delete from public.notifications where title in ('🎉 Bonus parrainage', '⬆️ Nouvelle version disponible');
