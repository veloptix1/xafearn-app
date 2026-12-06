import { SITE_URL } from '@/lib/config'

// Liens publics : s'ouvrent dans l'app si elle est installée, sinon sur le site.
export const shareUrls = {
  formation: (id: string) => `${SITE_URL}/series?f=${encodeURIComponent(id)}`,
  annonce: (id: string) => `${SITE_URL}/dashboard/market#p=${encodeURIComponent(id)}`,
  profil: (id: string) => `${SITE_URL}/u/#${encodeURIComponent(id)}`,
  telecharger: () => `${SITE_URL}/telecharger`,
}

// Messages de partage : courts, clairs, avec un appel à l'action
export const shareMessage = {
  formation: (titre: string) => `Découvre la formation « ${titre} » sur XAFEARN.\nOuvre-la directement dans l'application `,
  annonce: (titre: string) => `Une annonce à ne pas manquer sur le Market XAFEARN : « ${titre} ».\nOuvre-la directement dans l'application `,
  profil: (nom: string) => `Retrouve ${nom} sur XAFEARN.\nOuvre son profil directement dans l'application `,
  parrainage: () => `Rejoins-moi sur XAFEARN : formations, Market et récompenses.\nInscris-toi avec mon lien `,
}

/** Partage natif (application) ou navigateur ; copie le texte si rien d'autre n'est possible. */
export async function shareLink(text: string, url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  try {
    const { Share } = await import('@capacitor/share')
    await Share.share({ title: 'XAFEARN', text, url, dialogTitle: 'Partager XAFEARN' })
    return 'shared'
  } catch (e: any) {
    if (/cancel/i.test(String(e?.message || e))) return 'cancelled'
    // sinon : essai du partage navigateur, puis copie
  }
  try {
    if (navigator.share) { await navigator.share({ title: 'XAFEARN', text, url }); return 'shared' }
    await navigator.clipboard.writeText(`${text}\n${url}`)
    return 'copied'
  } catch {
    return 'failed'
  }
}
