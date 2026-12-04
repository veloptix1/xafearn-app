'use client'

import { useState, useEffect } from 'react'
import { PublicProfileView } from '@/components/PublicProfileView'

/** Route fixe /u/ : l'identifiant est lu dans le hash (/u/#uuid). */
export default function PublicProfilePage() {
  const [userId, setUserId] = useState('')
  useEffect(() => {
    const read = () => setUserId(window.location.hash.replace('#', '').trim())
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  if (!userId) return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  return <PublicProfileView userId={userId} />
}
