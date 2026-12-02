'use client'

import Link from 'next/link'
import { useMining } from '@/components/MiningCard'

/** Petite carte du dashboard : état du minage + compteur, le détail est sur /dashboard/minage */
export default function MiningTeaser() {
  const { st, loaded, status, mined, running } = useMining()

  // Fonctionnalité désactivée par l'admin (ou pas encore installée) : on n'affiche rien
  if (loaded && !st) return null

  const label = !st ? '…'
    : st.paused ? 'En pause'
    : status === 'mining' ? 'En cours'
    : status === 'ready' ? 'Terminé : à récupérer'
    : 'Lancer le minage'

  return (
    <Link href="/dashboard/minage" className="block bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-800 rounded-2xl p-4 text-white shadow-lg relative overflow-hidden active:scale-[0.98] transition">
      <div className="absolute top-0 right-0 w-24 h-24 bg-amber-400/20 rounded-full blur-2xl transform translate-x-8 -translate-y-8"></div>
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-11 h-11 shrink-0 bg-amber-400/20 rounded-xl flex items-center justify-center text-amber-300 ${running ? 'animate-pulse' : ''}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <div className="min-w-0">
            <p className="font-black text-sm leading-tight truncate">{st?.title || 'Minage'}</p>
            <p className="text-[11px] text-slate-400">{label}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {status !== 'idle' && st && (
            <span className="text-sm font-black tabular-nums text-amber-300">{mined.toFixed(3)}</span>
          )}
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
        </div>
      </div>
    </Link>
  )
}
