-- =====================================================================
-- XAFEARN — DROIT DE SUPPRESSION DES PREUVES VIDÉO (admin seulement)
-- Sans cette règle, Supabase refuse la suppression sans erreur visible.
-- À lancer après 67. Rejouable. Supabase > SQL Editor > coller TOUT > Run.
-- =====================================================================

drop policy if exists "admin_supprime_preuves_video" on storage.objects;
create policy "admin_supprime_preuves_video" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proof-videos' and public.is_admin());
