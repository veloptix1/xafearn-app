'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import StudioMonetShell from '@/components/StudioMonetShell'
import { loadStudio, fmtF } from '@/lib/studio-data'

const STATUT: Record<string, string> = { held: 'En cours', released: 'Terminée', disputed: 'Contestée', refunded: 'Remboursée' }

export default function StudioVentes() {
  const router = useRouter()
  const [d, setD] = useState<any>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    loadStudio().then((r) => { if (r.redirect) return router.replace('/login'); setD(r.data); setReady(true) })
  }, [router])
  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return null

  return (
    <StudioMonetShell title="Ventes">
      {d.ventes.length === 0 && <p className="text-sm text-slate-500 text-center py-8">Aucune vente avec ton lien pour le moment.</p>}
      {(d.ventes as any[]).map((v, i) => (
        <div key={i} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex justify-between gap-2"><p className="font-black text-sm truncate">{v.article}</p><p className="font-black text-sm shrink-0">{fmtF(v.ton_gain)}</p></div>
          <div className="flex justify-between text-[11px] text-slate-500"><span>{new Date(v.date).toLocaleDateString('fr-FR')} · prix {fmtF(v.prix)}</span><span>{STATUT[v.statut] || v.statut}</span></div>
        </div>
      ))}
    </StudioMonetShell>
  )
}
