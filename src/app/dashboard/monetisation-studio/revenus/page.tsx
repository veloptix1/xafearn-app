'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import StudioMonetShell from '@/components/StudioMonetShell'
import { loadStudio, fmtF } from '@/lib/studio-data'

export default function StudioRevenus() {
  const router = useRouter()
  const [d, setD] = useState<any>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    loadStudio().then((r) => { if (r.redirect) return router.replace('/login'); setD(r.data); setReady(true) })
  }, [router])
  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return null

  return (
    <StudioMonetShell title="Revenus">
      {(d.sources as any[]).map((s) => (
        <section key={s.code} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-black text-sm">{s.nom}</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-emerald-50 p-2"><p className="font-black text-emerald-700 text-sm">{fmtF(s.disponible)}</p><p className="text-[10px] text-slate-500">disponible</p></div>
            <div className="rounded-xl bg-amber-50 p-2"><p className="font-black text-amber-700 text-sm">{fmtF(s.en_attente)}</p><p className="text-[10px] text-slate-500">en attente</p></div>
            <div className="rounded-xl bg-slate-50 p-2"><p className="font-black text-sm">{fmtF(s.paye)}</p><p className="text-[10px] text-slate-500">versé</p></div>
          </div>
          {s.code === 'parrainage' && <p className="text-[11px] text-slate-500">Affiché pour information seulement : il n'est pas modifié ici.</p>}
        </section>
      ))}
      <p className="text-[11px] leading-relaxed text-slate-500 px-1">Un gain est disponible quand la vente est terminée. Les paiements sont confirmés par l'équipe.</p>
    </StudioMonetShell>
  )
}
