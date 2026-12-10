-- =====================================================================
-- XAFEARN — VIDÉOS DANS LES CONVERSATIONS (hébergées sur Cloudinary)
-- Ajoute le type « video » accepté par la base. Les vidéos sont envoyées sur Cloudinary (dossier xafearn/messages).
-- À lancer après 64. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

alter table public.messages drop constraint if exists messages_type_chk;
alter table public.messages add constraint messages_type_chk
  check (message_type in ('text', 'image', 'audio', 'file', 'video'));
