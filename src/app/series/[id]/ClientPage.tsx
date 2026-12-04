'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Ancien lien /series/[id]#ID : on redirige vers la fiche de la formation (accès contrôlé côté serveur). */
export default function SeriesDetailClient() {
  const router = useRouter()
  useEffect(() => {
    const id = window.location.hash.replace('#', '')
    router.replace(id ? `/series?f=${encodeURIComponent(id)}` : '/series')
  }, [router])
  return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
}
