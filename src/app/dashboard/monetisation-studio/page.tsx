'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import StudioMonetShell from '@/components/StudioMonetShell'
import MiniChart from '@/components/MiniChart'
import { loadStudio, fmtF } from '@/lib/studio-data'

export default function StudioAccueil() {
  const router = useRouter()
  const [d, setD] = useState<any>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    loadStudio().then((r) => {
      if (r.redirect) return router.replace('/login')
      setD(r.data); setReady(true)
    })
  }, [router])

  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return <div className="p-6 text-center text-sm text-slate-500">Impossible de charger le studio.</div>

  const dispo = d.sources.reduce((s: number, x: any) => s + Number(x.disponible || 0), 0)
  const enAttente = d.sources.reduce((s: number, x: any) => s + Number(x.en_attente || 0), 0)
  const monetOk = d.status === 'approved'

  return (
    <StudioMonetShell title="Accueil">
      <section className="rounded-3xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
        <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Revenus disponibles</p>
        <p className="text-3xl font-black mt-1">{fmtF(dispo)}</p>
        <p className="text-xs text-sky-50 mt-2">En attente : {fmtF(enAttente)} · {monetOk ? 'Compte monétisé' : 'Compte non monétisé'}</p>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <p className="font-black text-sm">30 derniers jours</p>
        <MiniChart serie={d.serie} />
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4"><p className="text-[11px] text-slate-500">Invités</p><p className="text-xl font-black">{d.invites}</p></div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4"><p className="text-[11px] text-slate-500">Ventes avec ton lien</p><p className="text-xl font-black">{d.ventes.length}</p></div>
      </section>

      <Link href="/dashboard/monetisation-studio/revenus" className="block bg-white border border-slate-200 rounded-2xl p-4 font-black text-sm">Voir les sources de revenus ›</Link>
    </StudioMonetShell>
  )
}
