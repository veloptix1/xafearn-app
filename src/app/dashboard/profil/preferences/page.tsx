'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { getThemePref, setThemePref, type ThemePref } from '@/lib/theme'

const OPTIONS: { key: ThemePref; label: string; icon: string; desc: string }[] = [
  { key: 'light', label: 'Clair', icon: '☀️', desc: 'Fond blanc' },
  { key: 'dark', label: 'Sombre', icon: '🌙', desc: 'Fond sombre, plus reposant la nuit' },
  { key: 'system', label: 'Automatique', icon: '📱', desc: 'Suit le réglage de ton téléphone' },
]

export default function PreferencesPage() {
  const [pref, setPref] = useState<ThemePref>('system')

  useEffect(() => { setPref(getThemePref()) }, [])

  const choose = (p: ThemePref) => {
    setPref(p)
    setThemePref(p)
  }

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-5 py-4 sticky top-0 z-50 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/profil" aria-label="Retour" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="text-lg font-black text-slate-900">Préférences</h1>
      </header>

      <div className="p-4 max-w-lg mx-auto mt-2 space-y-5">
        <section className="space-y-2">
          <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1">Apparence</h2>
          <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
            {OPTIONS.map((o, i) => (
              <button key={o.key} onClick={() => choose(o.key)} className={`w-full flex items-center gap-3 p-4 text-left active:bg-slate-50 ${i !== OPTIONS.length - 1 ? 'border-b border-slate-100' : ''}`}>
                <span className="text-2xl">{o.icon}</span>
                <span className="flex-1">
                  <span className="block font-bold text-slate-900 text-sm">{o.label}</span>
                  <span className="block text-[11px] text-slate-500">{o.desc}</span>
                </span>
                <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${pref === o.key ? 'border-sky-500' : 'border-slate-300'}`}>
                  {pref === o.key && <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />}
                </span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 px-1">Ce choix ne concerne que cet appareil.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1">Bientôt disponible</h2>
          <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden opacity-60">
            <div className="flex items-center gap-3 p-4 border-b border-slate-100"><span className="text-2xl">🌍</span><span className="font-bold text-slate-900 text-sm flex-1">Langue</span></div>
            <div className="flex items-center gap-3 p-4"><span className="text-2xl">💱</span><span className="font-bold text-slate-900 text-sm flex-1">Monnaie d&apos;affichage</span></div>
          </div>
        </section>
      </div>
    </main>
  )
}
