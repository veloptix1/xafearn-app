-- =====================================================================
-- XAFEARN — Taux des jetons (une seule source de vérité : la base de données)
-- À exécuter dans Supabase > SQL Editor, EN DERNIER (après 01 et 04).
--
-- Règles mises en place (demandées) :
--   • ACHAT        : 1 000 FCFA  →  300 jetons          (1 jeton coûte 3,33 F)
--   • CONVERSION   : 100 jetons  →  30 FCFA             (1 jeton = 0,30 F)
--   • RETRAIT DIRECT de jetons : minimum 500 FCFA (soit 1 667 jetons) pour ne pas payer de micro-retraits
--
-- Les trois valeurs sont stockées dans la table app_settings. Pour les changer plus tard, sans toucher au code :
--   update public.app_settings set value = '0.40' where key = 'coin_fcfa_rate';
-- Le site et l'app lisent ces valeurs : l'affichage et le calcul ne peuvent plus se contredire.
-- Les prix exprimés en jetons (épisodes, produits, tour de roue…) ne changent pas : ils coûtent simplement plus
-- cher en FCFA qu'avant (voir le détail dans le message d'accompagnement).
-- =====================================================================

insert into public.app_settings (key, value, updated_at) values
  ('coins_per_1000_fcfa',   '300',  now()),
  ('coin_fcfa_rate',        '0.30', now()),
  ('coin_withdraw_min_fcfa','500',  now())
on conflict (key) do update set value = excluded.value, updated_at = now();

-- Taux courants (lisibles par les utilisateurs connectés)
create or replace function public.get_coin_rates()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'coins_per_1000_fcfa', coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'coins_per_1000_fcfa'), 300),
    'fcfa_per_coin',       coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'coin_fcfa_rate'), 0.30),
    'min_withdraw_fcfa',   coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'coin_withdraw_min_fcfa'), 500),
    'min_buy_fcfa',        100
  );
$$;

revoke all on function public.get_coin_rates() from public, anon;
grant execute on function public.get_coin_rates() to authenticated;


-- ─────────────────────────────────────────────────────────────────────
-- ACHAT de jetons avec le solde FCFA
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.buy_coins_with_balance(p_fcfa integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid       uuid := auth.uid();
  p         record;
  rates     jsonb := public.get_coin_rates();
  per_1000  numeric := (rates ->> 'coins_per_1000_fcfa')::numeric;
  min_fcfa  integer := (rates ->> 'min_buy_fcfa')::integer;
  coins     integer;
  v_balance numeric;
  v_coins   integer;
begin
  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;
  if p_fcfa is null or p_fcfa < min_fcfa then
    return jsonb_build_object('success', false, 'error', 'Le minimum est de ' || min_fcfa || ' FCFA.');
  end if;

  coins := floor(p_fcfa::numeric / 1000 * per_1000)::integer;
  if coins < 1 then
    return jsonb_build_object('success', false, 'error', 'Montant trop faible.');
  end if;

  select id, balance into p from public.profiles where id = uid for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Profil introuvable');
  end if;
  if coalesce(p.balance, 0) < p_fcfa then
    return jsonb_build_object('success', false, 'error', 'Solde FCFA insuffisant.');
  end if;

  update public.profiles
     set balance = balance - p_fcfa,
         coins_balance = coalesce(coins_balance, 0) + coins
   where id = uid
  returning balance, coins_balance into v_balance, v_coins;

  return jsonb_build_object('success', true, 'coins', coins, 'new_balance', v_balance, 'new_coins', v_coins);
end;
$$;

revoke all on function public.buy_coins_with_balance(integer) from public, anon;
grant execute on function public.buy_coins_with_balance(integer) to authenticated;


-- ─────────────────────────────────────────────────────────────────────
-- CONVERSION jetons → solde FCFA (remplace l'écriture directe faite par la page du site)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.convert_coins_to_balance(p_coins integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid       uuid := auth.uid();
  v_coins   integer;
  rate      numeric := (public.get_coin_rates() ->> 'fcfa_per_coin')::numeric;
  v_fcfa    numeric;
  v_balance numeric;
begin
  if uid is null then
    return jsonb_build_object('success', false, 'error', 'Non connecté');
  end if;
  if p_coins is null or p_coins < 1 then
    return jsonb_build_object('success', false, 'error', 'Entre un montant valide.');
  end if;

  select coins_balance into v_coins from public.profiles where id = uid for update;
  if v_coins is null then
    return jsonb_build_object('success', false, 'error', 'Profil introuvable');
  end if;
  if v_coins < p_coins then
    return jsonb_build_object('success', false, 'error', 'Tu n''as pas assez de jetons.');
  end if;

  v_fcfa := round(p_coins * rate, 2);

  update public.profiles
     set coins_balance = coins_balance - p_coins,
         balance = coalesce(balance, 0) + v_fcfa
   where id = uid
  returning balance into v_balance;

  insert into public.coin_conversions (user_id, coins_converted, fcfc_received, commission)
  values (uid, p_coins, v_fcfa, p_coins - v_fcfa);

  insert into public.notifications (user_id, title, message, link)
  values (uid, 'Conversion réussie',
          'Tu as converti ' || p_coins || ' jetons et reçu ' || round(v_fcfa)::bigint || ' FCFA sur ton solde.',
          '/dashboard/historique');

  return jsonb_build_object('success', true, 'fcfa', v_fcfa, 'new_balance', v_balance, 'new_coins', v_coins - p_coins);
end;
$$;

revoke all on function public.convert_coins_to_balance(integer) from public, anon;
grant execute on function public.convert_coins_to_balance(integer) to authenticated;


-- ─────────────────────────────────────────────────────────────────────
-- RETRAIT DIRECT de jetons (même signature qu'avant ; taux et minimum viennent des réglages)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.request_coin_withdrawal(p_user_id uuid, p_coins integer, p_method text, p_phone text)
returns json
language plpgsql
security definer
set search_path = public
as $function$
declare
  uid           uuid := auth.uid();
  rates         jsonb := public.get_coin_rates();
  v_rate        numeric := (rates ->> 'fcfa_per_coin')::numeric;
  v_min_fcfa    numeric := (rates ->> 'min_withdraw_fcfa')::numeric;
  v_coins       integer;
  v_fcfa        integer;
  v_phone       text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
  v_withdrawal  text;
begin
  if uid is null or p_user_id is distinct from uid then
    return json_build_object('success', false, 'error', 'Action non autorisée.');
  end if;
  if p_coins is null or p_coins < 1 then
    return json_build_object('success', false, 'error', 'Montant invalide.');
  end if;
  if p_coins > 100000000 then
    return json_build_object('success', false, 'error', 'Montant trop élevé.');
  end if;
  if v_phone !~ '^\+?[0-9]{8,15}$' then
    return json_build_object('success', false, 'error', 'Numéro de téléphone invalide.');
  end if;
  if length(trim(coalesce(p_method, ''))) < 2 or length(p_method) > 50 then
    return json_build_object('success', false, 'error', 'Moyen de retrait invalide.');
  end if;

  v_fcfa := floor(p_coins * v_rate)::integer;
  if v_fcfa < v_min_fcfa then
    return json_build_object('success', false,
      'error', 'Minimum ' || round(v_min_fcfa)::bigint || ' FCFA (soit ' || ceil(v_min_fcfa / v_rate)::bigint || ' jetons).');
  end if;

  select coins_balance into v_coins from public.profiles where id = uid for update;
  if v_coins is null then
    return json_build_object('success', false, 'error', 'Utilisateur introuvable.');
  end if;
  if v_coins < p_coins then
    return json_build_object('success', false, 'error', 'Solde de jetons insuffisant.');
  end if;

  insert into public.withdrawals (user_id, amount, method, phone, status, type)
  values (uid, v_fcfa, trim(p_method), v_phone, 'pending', 'coins_exchange')
  returning id::text into v_withdrawal;

  update public.profiles set coins_balance = coins_balance - p_coins where id = uid;

  insert into public.notifications (user_id, title, message, link)
  values (uid, 'Demande de retrait envoyée',
          'Ta demande de ' || v_fcfa || ' FCFA est en cours de traitement.', '/dashboard/historique');

  return json_build_object('success', true, 'fcfa_amount', v_fcfa, 'withdrawal_id', v_withdrawal);
exception when others then
  raise warning 'request_coin_withdrawal: %', sqlerrm;
  return json_build_object('success', false, 'error', 'Une erreur est survenue. Réessaie.');
end;
$function$;

revoke all on function public.request_coin_withdrawal(uuid, integer, text, text) from public, anon;
grant execute on function public.request_coin_withdrawal(uuid, integer, text, text) to authenticated;
