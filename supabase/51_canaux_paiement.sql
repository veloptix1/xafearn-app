-- =====================================================================
-- XAFEARN — CANAUX DE PAIEMENT PAR PAYS ET PAR RÉSEAU
-- Admin : sections SoleasPay (canal 1) et LeekPay (canal 2). Membres : « Canal de paiement 1 / 2 ».
-- Un canal, un pays ou un réseau désactivé apparaît « Indisponible » et ne peut pas être choisi.
-- À lancer après 49. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

create table if not exists public.payment_countries (
  code       text primary key,          -- ex. CM
  nom        text not null,
  indicatif  text not null,
  position   integer not null default 0
);
alter table public.payment_countries enable row level security;
revoke all on public.payment_countries from anon, authenticated;

create table if not exists public.payment_routes (
  channel    text not null check (channel in ('canal1', 'canal2')),   -- canal1 = SoleasPay, canal2 = LeekPay
  country    text not null,                                          -- code pays, ou '*' pour le canal entier
  network    text not null default '',                               -- nom du réseau, '' pour le pays
  enabled    boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (channel, country, network)
);
alter table public.payment_routes enable row level security;
revoke all on public.payment_routes from anon, authenticated;

insert into public.payment_countries (code, nom, indicatif, position) values
  ('CM', 'Cameroun', '+237', 1), ('TG', 'Togo', '+228', 2), ('CI', 'Côte d''Ivoire', '+225', 3),
  ('GA', 'Gabon', '+241', 4), ('SN', 'Sénégal', '+221', 5), ('ZM', 'Zambie', '+260', 6),
  ('CG', 'Congo', '+242', 7), ('BJ', 'Bénin', '+229', 8), ('CD', 'RD Congo', '+243', 9),
  ('NE', 'Niger', '+227', 10), ('ML', 'Mali', '+223', 11)
on conflict (code) do nothing;

-- Interrupteur de chaque canal entier, et de chaque pays (actifs par défaut)
insert into public.payment_routes (channel, country, network, enabled)
select c.ch, '*', '', true from (values ('canal1'), ('canal2')) c(ch)
on conflict do nothing;
insert into public.payment_routes (channel, country, network, enabled)
select c.ch, k.code, '', true from (values ('canal1'), ('canal2')) c(ch), public.payment_countries k
on conflict do nothing;

-- Réseaux par pays (point de départ, modifiable depuis l'admin)
insert into public.payment_routes (channel, country, network, enabled)
select c.ch, n.country, n.network, true
from (values ('canal1'), ('canal2')) c(ch),
     (values ('CM','Orange Money'),('CM','MTN MoMo'),
             ('TG','T-Money'),('TG','Moov Flooz'),
             ('CI','Orange Money'),('CI','MTN MoMo'),('CI','Moov Money'),('CI','Wave'),
             ('GA','Airtel Money'),('GA','Moov Money'),
             ('SN','Orange Money'),('SN','Wave'),('SN','Free Money'),
             ('ZM','MTN MoMo'),('ZM','Airtel Money'),
             ('CG','Airtel Money'),('CG','MTN MoMo'),
             ('BJ','MTN MoMo'),('BJ','Moov Money'),
             ('CD','Airtel Money'),('CD','M-Pesa'),('CD','Orange Money'),
             ('NE','Airtel Money'),('NE','Moov Money'),
             ('ML','Orange Money'),('ML','Moov Money')) n(country, network)
on conflict do nothing;

-- Lecture pour tous les membres connectés : pays et réseaux, avec leur état (disponible ou non)
create or replace function public.get_payment_routes()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  return jsonb_build_object('success', true, 'channels', (
    select jsonb_object_agg(ch, jsonb_build_object(
      'enabled', coalesce((select r.enabled from public.payment_routes r where r.channel = ch and r.country = '*' and r.network = ''), false),
      'countries', (select coalesce(jsonb_agg(jsonb_build_object(
          'code', k.code, 'nom', k.nom, 'indicatif', k.indicatif,
          'enabled', coalesce((select r.enabled from public.payment_routes r where r.channel = ch and r.country = k.code and r.network = ''), false),
          'networks', (select coalesce(jsonb_agg(jsonb_build_object('name', r.network, 'enabled', r.enabled) order by r.network), '[]'::jsonb)
                       from public.payment_routes r where r.channel = ch and r.country = k.code and r.network <> '')
        ) order by k.position), '[]'::jsonb) from public.payment_countries k)
    ))
    from (values ('canal1'), ('canal2')) c(ch)));
end;
$$;

-- Contrôle côté serveur : ce couple canal / pays / réseau est-il disponible ?
create or replace function public.payment_route_ok(p_channel text, p_country text, p_network text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.enabled from public.payment_routes r where r.channel = p_channel and r.country = '*' and r.network = '')
    and (select r.enabled from public.payment_routes r where r.channel = p_channel and r.country = p_country and r.network = '')
    and (p_network = '' or (select r.enabled from public.payment_routes r where r.channel = p_channel and r.country = p_country and r.network = p_network)),
    false);
$$;

-- Admin : activer / désactiver un canal, un pays ou un réseau
create or replace function public.admin_payment_route_save(p_channel text, p_country text, p_network text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.control_assert_admin();
  if p_channel not in ('canal1', 'canal2') then return jsonb_build_object('success', false, 'error', 'Canal inconnu.'); end if;
  insert into public.payment_routes (channel, country, network, enabled, updated_at)
  values (p_channel, coalesce(p_country, '*'), coalesce(p_network, ''), p_enabled, now())
  on conflict (channel, country, network) do update set enabled = excluded.enabled, updated_at = now();
  perform public.control_log('canal_paiement', null, jsonb_build_object('canal', p_channel, 'pays', p_country, 'reseau', p_network, 'actif', p_enabled));
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['get_payment_routes()', 'payment_route_ok(text,text,text)', 'admin_payment_route_save(text,text,text,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
