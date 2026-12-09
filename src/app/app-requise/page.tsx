'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SITE_URL } from '@/lib/config'

/** Affiché sur le web juste après l'inscription : le membre doit télécharger l'application pour continuer. */
export default function AppRequisePage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    import('@capacitor/core').then(({ Capacitor }) => {
      if (Capacitor.isNativePlatform()) router.replace('/dashboard')
      else setReady(true)
    }).catch(() => setReady(true))
  }, [router])

  if (!ready) return <div className="min-h-dvh bg-slate-50 dark:bg-slate-950" />

  return (
    <main className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <img src="/logo.png" alt="XAFEARN" className="h-16 w-16 rounded-2xl shadow-lg" />
      <h1 className="mt-6 text-2xl font-black">Ton compte est créé</h1>
      <p className="mt-2 max-w-xs text-sm text-slate-600 dark:text-slate-400">Pour continuer, télécharge l&apos;application XAFEARN sur ton téléphone. Tout se passe dans l&apos;app.</p>
      <a href={`${SITE_URL}/telecharger`} className="mt-8 w-full max-w-xs rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-4 font-black text-white shadow-lg shadow-sky-500/30">Télécharger l&apos;application</a>
      <p className="mt-6 max-w-xs text-xs text-slate-500">Déjà installée ? Ouvre-la et connecte-toi avec ton e-mail et ton mot de passe.</p>
    </main>
  )
}
