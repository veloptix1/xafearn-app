'use client'

import { fmtNum } from '@/lib/formations'

type Props = { name: string; formation: string; code: string; date?: string; onClose: () => void; onShare: () => void }

/** Certificat de réussite : carte à capturer / partager. */
export default function CertificateModal({ name, formation, code, date, onClose, onShare }: Props) {
  const d = date ? new Date(date) : new Date()
  const when = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  void fmtNum
  return (
    <div className="fixed inset-0 z-[300] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="relative bg-gradient-to-br from-amber-50 via-white to-sky-50 rounded-2xl p-6 border-4 border-double border-amber-400 shadow-2xl text-center">
          <p className="text-[10px] font-black tracking-[0.3em] text-amber-600">CERTIFICAT DE RÉUSSITE</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="XAFEARN" className="h-6 mx-auto mt-3 mb-4" />
          <p className="text-xs text-slate-500">Décerné à</p>
          <p className="text-2xl font-black text-slate-900 mt-1 break-words">{name}</p>
          <p className="text-xs text-slate-500 mt-4">pour avoir terminé la formation</p>
          <p className="text-lg font-bold text-sky-700 mt-1 leading-snug break-words">« {formation} »</p>
          <p className="text-xs text-slate-500 mt-4">le {when}</p>
          <p className="mt-4 text-[10px] font-mono text-slate-400">N° {code}</p>
          <div className="absolute -top-3 -right-3 w-12 h-12 rounded-full bg-amber-400 text-2xl flex items-center justify-center shadow-lg">🎓</div>
        </div>
        <div className="flex gap-2 mt-3">
          <button onClick={onShare} className="flex-1 py-3 bg-sky-500 text-white font-bold rounded-xl active:bg-sky-600">Partager</button>
          <button onClick={onClose} className="flex-1 py-3 bg-white text-slate-700 font-bold rounded-xl active:bg-slate-100">Fermer</button>
        </div>
      </div>
    </div>
  )
}
