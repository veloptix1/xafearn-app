// Envoi des vidéos du réseau vers Cloudinary (même préréglage que les formations).
// La livraison est optimisée à la lecture : 720 px maximum, qualité adaptée au téléphone.

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024

export function cloudinaryReady(): boolean {
  return !!(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME && process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET)
}

export async function uploadVideoToCloudinary(file: File): Promise<string> {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  if (!cloud || !preset) throw new Error('Configuration Cloudinary manquante.')
  const form = new FormData()
  form.append('file', file)
  form.append('upload_preset', preset)
  form.append('folder', 'xafearn/reseau')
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
