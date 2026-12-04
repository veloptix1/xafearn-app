'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'

type Latest = { build: number; version_name: string; apk_url: string; changelog: string; published_at: string }

async function openExternal(url: string) {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
      return
    }
  } catch { /* navigateur classique */ }
  window.location.href = url
}

/** Page publique de téléchargement : à partager (lien stable : /telecharger). */
export default function TelechargerPage() {
  const [latest, setLatest] = useState<Latest | null | undefined>(undefined)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      const { data, error } = await createClient().rpc('get_latest_app_version')
      if (error) return setLatest(null)
      setLatest(data && typeof data.build === 'number' ? (data as Latest) : null)
    })()
  }, [])

  const share = async () => {
    const url = `${SITE_URL}/telecharger`
    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title: 'XAFEARN', text: 'Télécharge XAFEARN', url, dialogTitle: 'Partager' })
      return
    } catch { /* hors application */ }
    try {
      if (navigator.share) { await navigator.share({ title: 'XAFEARN', text: 'Télécharge XAFEARN', url }); return }
      await navigator.clipboard.writeText(url)
      setMsg('Lien copié.')
    } catch { /* annulé */ }
  }

  return (
    <main className="min-h-dvh bg-gradient-to-br from-emerald-50 via-white to-sky-50 flex flex-col items-center px-6 py-10">
      <img src="/logo.png" alt="XAFEARN" className="h-9 mb-8" />
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
        <p className="text-5xl">📲</p>
        <h1 className="text-2xl font-black text-slate-900">Télécharger XAFEARN</h1>
        {latest === undefined ? (
          <div className="w-7 h-7 mx-auto border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" />
        ) : latest ? (
          <>
            <p className="text-sm text-slate-600">Version <b>{latest.version_name}</b> · build {latest.build}</p>
            {latest.changelog && <p className="text-xs text-slate-500 text-left bg-slate-50 rounded-xl p-3 whitespace-pre-wrap">{latest.changelog}</p>}
            <button onClick={() => openExternal(latest.apk_url)} className="block w-full py-4 bg-emerald-500 text-white font-black rounded-xl active:scale-95 transition">
              Télécharger l&apos;application Android
            </button>
            <button onClick={share} className="block w-full py-3 bg-slate-100 text-slate-800 font-bold rounded-xl">Partager ce lien</button>
            {msg && <p className="text-xs text-emerald-700">{msg}</p>}
            <div className="text-left text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
              <p className="font-bold text-slate-800">Installation (Android)</p>
              <p>1. Appuie sur le bouton ci-dessus et attends la fin du téléchargement.</p>
              <p>2. Ouvre le fichier <b>xafearn.apk</b> depuis tes téléchargements.</p>
              <p>3. Si Android le demande, autorise l&apos;installation depuis ce navigateur.</p>
              <p>4. Connecte-toi avec ton compte : tes données sont conservées.</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">Aucune version disponible pour le moment. Reviens bientôt !</p>
        )}
      </div>
      <Link href="/" className="mt-6 text-xs text-slate-500 underline">Retour à l&apos;accueil</Link>
    </main>
  )
}
