-- =====================================================================
-- XAFEARN — CYBER LAB : 300 niveaux de sécurité informatique (éthique, environnement simulé)
-- Aucune cible réelle : chaque lab est une simulation dans l'application, le drapeau est vérifié par le serveur.
-- Les niveaux « brouillon » ne sont visibles que de l'admin, qui peut ouvrir n'importe quel niveau.
-- À lancer après 33 (économie). Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

insert into public.economy_settings (key, value) values ('cyber_lab', '{"enabled": false}')
on conflict (key) do nothing;

create table if not exists public.hack_levels (
  num        integer primary key check (num between 1 and 300),
  track      text not null,
  title      text not null,
  status     text not null default 'draft' check (status in ('draft', 'published')),
  lesson     text not null default '',
  lab        jsonb,            -- { files: { "/chemin": "contenu" } } : simulation locale, aucune machine réelle
  flag       text,             -- drapeau attendu (jamais renvoyé aux membres avant résolution)
  created_at timestamptz not null default now()
);
alter table public.hack_levels enable row level security;   -- accès uniquement par les fonctions

create table if not exists public.hack_progress (
  user_id      uuid not null,
  level_num    integer not null references public.hack_levels(num),
  completed_at timestamptz not null default now(),
  primary key (user_id, level_num)
);
alter table public.hack_progress enable row level security;
drop policy if exists "hack_progress_own" on public.hack_progress;
create policy "hack_progress_own" on public.hack_progress for select to authenticated using (user_id = auth.uid());

-- 300 niveaux répartis en parcours (structure complète ; le contenu s'ajoute niveau par niveau)
insert into public.hack_levels (num, track, title, status, lesson)
select g,
  case when g <= 30 then 'Fondamentaux'
       when g <= 70 then 'Systèmes Linux'
       when g <= 110 then 'Réseaux'
       when g <= 150 then 'Applications web (défense)'
       when g <= 190 then 'Cryptographie'
       when g <= 230 then 'Investigation numérique'
       when g <= 270 then 'Sécurité défensive'
       else 'Parcours avancé' end,
  case when g = 1 then 'Premier pas : le terminal' else 'Niveau ' || g end,
  case when g = 1 then 'published' else 'draft' end,
  ''
from generate_series(1, 300) g
on conflict (num) do nothing;

-- Premier niveau, complet : règles d'éthique puis lab guidé
update public.hack_levels set
  lesson = 'REGLES D''ETHIQUE (a lire avant tout)' || E'\n' ||
    '1. Tu n''attaques jamais un systeme qui ne t''appartient pas, ni sans autorisation ecrite.' || E'\n' ||
    '2. Ce cyber lab est une simulation : tu y progresses sans risque pour personne.' || E'\n' ||
    '3. Ce que tu apprends sert a defendre, auditer et proteger, jamais a nuire.' || E'\n' ||
    '4. Une faille trouvee dans un vrai service se signale au responsable, pas sur les reseaux.' || E'\n\n' ||
    'OBJECTIF : utilise les commandes ls, cd, cat, pwd pour trouver le drapeau cache. Le drapeau a la forme XAF{...}.' || E'\n' ||
    'Indice : les dossiers caches commencent par un point. Commence par ls -la.',
  lab = '{"files": {
     "/home/etudiant/notes.txt": "Bienvenue au Cyber Lab. Explore le dossier avec ls.",
     "/home/etudiant/.cache/readme.txt": "Rien d''utile ici, continue.",
     "/home/etudiant/.secret/drapeau.txt": "Bravo. Le drapeau est : XAF{premier_pas_0001}"}}'::jsonb,
  flag = 'XAF{premier_pas_0001}'
where num = 1;

-- Administration : activer, désactiver, publier un niveau
create or replace function public.hack_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'enabled')::boolean from public.economy_settings where key = 'cyber_lab'), false);
$$;

-- Accès à un niveau : admin = tout ; membre = niveau publié, dans l'ordre (le précédent doit être réussi)
create or replace function public.hack_can_access(p_num integer)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_status text;
begin
  if uid is null then return false; end if;
  if public.is_admin() then return true; end if;
  if not public.hack_enabled() then return false; end if;
  select status into v_status from public.hack_levels where num = p_num;
  if v_status is distinct from 'published' then return false; end if;
  if p_num = 1 then return true; end if;
  return exists (select 1 from public.hack_progress where user_id = uid and level_num = p_num - 1);
end;
$$;

-- Liste des niveaux visibles pour l'utilisateur (sans contenu du lab ni drapeau)
create or replace function public.hack_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if not (public.is_admin() or public.hack_enabled()) then
    return jsonb_build_object('success', true, 'enabled', false, 'levels', '[]'::jsonb, 'is_admin', false); end if;
  return jsonb_build_object('success', true, 'enabled', true, 'is_admin', public.is_admin(),
    'levels', coalesce((select jsonb_agg(jsonb_build_object(
        'num', l.num, 'track', l.track, 'title', l.title, 'status', l.status,
        'done', exists (select 1 from public.hack_progress p where p.user_id = uid and p.level_num = l.num),
        'accessible', public.hack_can_access(l.num))
      order by l.num) from public.hack_levels l
      where public.is_admin() or l.status = 'published'), '[]'::jsonb));
end;
$$;

-- Contenu d'un niveau (leçon + simulation), jamais le drapeau
create or replace function public.hack_get(p_num integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l record;
begin
  if not public.hack_can_access(p_num) then return jsonb_build_object('success', false, 'error', 'Niveau verrouillé ou indisponible.'); end if;
  select * into l from public.hack_levels where num = p_num;
  return jsonb_build_object('success', true, 'num', l.num, 'track', l.track, 'title', l.title, 'lesson', l.lesson,
    'has_lab', l.lab is not null, 'status', l.status);
end;
$$;

-- Simulation du terminal : commandes limitées, lecture seule, aucune machine réelle
create or replace function public.hack_exec(p_num integer, p_cmd text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l record; c text := trim(coalesce(p_cmd, '')); parts text[]; arg text; files jsonb; dir text := '/home/etudiant'; out text;
begin
  if not public.hack_can_access(p_num) then return jsonb_build_object('success', false, 'error', 'Niveau verrouillé.'); end if;
  select * into l from public.hack_levels where num = p_num;
  if l.lab is null then return jsonb_build_object('success', true, 'output', 'Ce niveau n''a pas encore de simulation.'); end if;
  files := l.lab -> 'files';
  parts := regexp_split_to_array(c, '\s+');
  arg := coalesce(parts[2], '');
  if c = '' then out := '';
  elsif parts[1] = 'help' then out := 'Commandes : ls [-la], cat <fichier>, pwd, whoami, help';
  elsif parts[1] = 'pwd' then out := dir;
  elsif parts[1] = 'whoami' then out := 'etudiant';
  elsif parts[1] = 'ls' then
    out := (select string_agg(substring(k from length(dir) + 2), '  ') from jsonb_object_keys(files) k
             where k like dir || '/%' and (parts[2] = '-la' or substring(k from length(dir) + 2) not like '.%' and substring(k from length(dir) + 2) not like '%/%'));
    if out is null then out := ''; end if;
  elsif parts[1] = 'cat' then
    if arg = '' then out := 'cat : fichier manquant';
    elsif files ? (dir || '/' || arg) then out := files ->> (dir || '/' || arg);
    else out := 'cat : ' || arg || ' : fichier introuvable'; end if;
  else
    out := parts[1] || ' : commande inconnue (tape help)';
  end if;
  return jsonb_build_object('success', true, 'output', out);
end;
$$;

-- Valider le drapeau : le niveau précédent doit être réussi ; l'admin peut aussi valider sans progresser
create or replace function public.hack_submit(p_num integer, p_flag text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l record;
begin
  if uid is null then return jsonb_build_object('success', false, 'error', 'Non connecté'); end if;
  if not public.hack_can_access(p_num) then return jsonb_build_object('success', false, 'error', 'Niveau verrouillé.'); end if;
  select * into l from public.hack_levels where num = p_num;
  if l.flag is null then return jsonb_build_object('success', false, 'error', 'Ce niveau n''a pas encore de drapeau.'); end if;
  if trim(coalesce(p_flag, '')) <> l.flag then return jsonb_build_object('success', false, 'error', 'Drapeau incorrect. Continue d''explorer.'); end if;
  insert into public.hack_progress (user_id, level_num) values (uid, p_num) on conflict do nothing;
  return jsonb_build_object('success', true, 'message', 'Niveau réussi ✓');
end;
$$;

-- Admin : activer / désactiver l'univers, publier un niveau
create or replace function public.admin_hack_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.control_assert_admin();
  if p ? 'enabled' then
    insert into public.economy_settings (key, value) values ('cyber_lab', jsonb_build_object('enabled', (p ->> 'enabled')::boolean))
    on conflict (key) do update set value = jsonb_build_object('enabled', (p ->> 'enabled')::boolean), updated_at = now();
  end if;
  if p ? 'publish_num' then
    update public.hack_levels set status = 'published' where num = (p ->> 'publish_num')::int;
  end if;
  perform public.control_log('cyber_lab', null, p);
  return jsonb_build_object('success', true);
exception when others then
  return jsonb_build_object('success', false, 'error', sqlerrm);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['hack_enabled()', 'hack_can_access(integer)', 'hack_list()', 'hack_get(integer)', 'hack_exec(integer,text)', 'hack_submit(integer,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.admin_hack_save(jsonb) from public, anon;
  grant execute on function public.admin_hack_save(jsonb) to authenticated;
end $$;
