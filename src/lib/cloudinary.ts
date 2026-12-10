// Envoi des vidéos du réseau vers Cloudinary (même préréglage que les formations).
// La livraison est optimisée à la lecture : 720 px maximum, qualité adaptée au téléphone.

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024

export function cloudinaryReady(): boolean {
  return !!(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME && process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET)
}

export async function uploadVideoToCloudinary(file: File, folder = 'xafearn/reseau'): Promise<string> {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  if (!cloud || !preset) throw new Error('Configuration Cloudinary manquante.')
  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)
  form.append('folder', folder)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, { method: 'POST', body: form })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error('Envoi de la vidéo impossible : ' + (err?.error?.message || 'erreur inconnue'))
  }
  const data = await res.json()
  const url: string = data.secure_url
  // Livraison optimisée : taille et qualité adaptées, donc moins de données pour les lecteurs
  return url.replace('/video/upload/', '/video/upload/q_auto,w_720,c_limit/')
}

/**
 * Vignette légère d'une vidéo Cloudinary : une image fixe (première seconde), sans télécharger la vidéo.
 * Renvoie null si l'URL n'est pas une vidéo Cloudinary (ancienne vidéo hébergée sur Supabase).
 */
export function videoThumb(url: string | null | undefined): string | null {
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) return null
  return url
    .replace('/video/upload/', '/video/upload/so_0,w_480,c_fill,ar_9:14,f_jpg/')
    .replace(/\.(mp4|webm|mov)(\?.*)?$/i, '.jpg')
}

/** Image (photo de groupe) envoyée sur Cloudinary ; renvoie l'URL sécurisée. */
export async function uploadImageToCloudinary(file: File, folder = 'xafearn/groupes'): Promise<string> {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  if (!cloud || !preset) throw new Error('Configuration Cloudinary manquante.')
  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)
  form.append('folder', folder)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: form })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error('Envoi de la photo impossible : ' + (err?.error?.message || 'erreur inconnue'))
  }
  const data = await res.json()
  return data.secure_url as string
}
