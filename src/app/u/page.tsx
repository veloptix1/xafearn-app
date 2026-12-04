'use client'

// Route fixe « /u/ » : l'identifiant du profil est dans le hash (/u/#uuid).
// Pas de segment dynamique, donc la page est bien présente dans l'export statique.
import PublicProfilePage from './[username]/page'

export default function PublicProfileIndex() {
  return <PublicProfilePage />
}
