'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Latest = { build: number; version_name: string; apk_url: string; changelog: string; min_build: number }
const DISMISS_KEY = 'xaf_update_dismissed'

async function openApk(url: string) {
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url })
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}

/** Vérifie la version de l'app Android. Mise à jour obligatoire = accès bloqué jusqu'à l'installation. */
export default function AppUpdateGate() {
  const [latest, setLatest] = useState<Latest | null>(null)
  const [current, setCurrent] = useState<number | null>(null)
  const [dismissed, setDismissed] = useState<number>(0)

  useEffect(() => {
    const native = !!(window as any).Capacitor?.isNativePlatform?.()
    if (!native) return
    let alive = true
    ;(async () => {
      try {
        const { App } = await import('@capacitor/app')
        const info = await App.getInfo()
        const build = parseInt(String(info.build), 10)
        const { data } = await createClient().rpc('get_latest_app_version')
        if (!alive || !data || typeof data.build !== 'number' || !build) return
        setCurrent(build)
        setLatest(data as Latest)
        setDismissed(parseInt(localStorage.getItem(DISMISS_KEY) || '0', 10))
      } catch { /* hors application : rien à vérifier */ }
    })()
    return () => { alive = false }
  }, [])

  if (!latest || current === null || current >= latest.build) return null

  const mandatory = current < latest.min_build

  if (mandatory) {
    return (
      <div className="fixed inset-0 z-[1000] bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <img src="/logo.png" alt="XAFEARN" className="h-8 mb-8 opacity-90" />
        <p className="text-5xl mb-4">⬆️</p>
        <h1 className="text-2xl font-black">Mise à jour obligatoire</h1>
        <p className="text-sm text-slate-300 mt-2 max-w-sm leading-relaxed">
          Une nouvelle version de XAFEARN ({latest.version_name}) est nécessaire pour continuer. Installe-la pour retrouver l&apos;accès.
        </p>
        {latest.changelog && <p className="text-xs text-slate-400 mt-4 max-w-sm whitespace-pre-wrap">{latest.changelog}</p>}
        <button onClick={() => openApk(latest.apk_url)} className="mt-8 w-full max-w-sm py-4 bg-emerald-500 text-slate-950 font-black rounded-xl active:scale-95 transition">
          Télécharger la mise à jour
        </button>
        <p className="text-[11px] text-slate-500 mt-4 max-w-sm">Ouvre le fichier téléchargé et valide l&apos;installation. Tes données et ton solde restent intacts.</p>
      </div>
    )
  }

  if (dismissed >= latest.build) return null
  return (
    <div className="fixed left-3 right-3 z-[900] bg-slate-900 text-white rounded-2xl shadow-2xl p-4 flex items-center gap-3" style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 5.5rem)' }}>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-black">Nouvelle version disponible</p>
        <p className="text-[11px] text-slate-300 truncate">XAFEARN {latest.version_name} — {latest.changelog || 'améliorations et corrections'}</p>
      </div>
      <button onClick={() => { localStorage.setItem(DISMISS_KEY, String(latest.build)); setDismissed(latest.build) }} className="text-xs text-slate-400 px-2 py-2">Plus tard</button>
      <button onClick={() => openApk(latest.apk_url)} className="text-xs font-black bg-emerald-500 text-slate-950 px-3 py-2 rounded-lg">Mettre à jour</button>
    </div>
  )
}
