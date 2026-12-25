'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

/** Studio : revenus d'un compte monétisé. Les montants viennent du grand livre des revenus, séparé du reste. */
export default function StudioRevenusPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [d, setD] = useState<any>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('monet_revenue_me')
    setD(data)
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return <div className="p-6 text-center text-sm text-slate-500">Impossible de charger tes revenus.</div>

  const restant = Math.max((d.mois_plafond || 0) - (d.mois_utilise || 0), 0)

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/studio/monetisation" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Mes revenus</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        {!d.monetized && <p className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">Tes revenus de monétisation s'activent quand ton compte est monétisé.</p>}
        <section className="rounded-3xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
          <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Disponible</p>
          <p className="text-3xl font-black mt-1">{fmt(d.available)} F</p>
          <p className="text-xs text-sky-50 mt-2">En attente : {fmt(d.pending)} F · Déjà versé : {fmt(d.paid)} F</p>
        </section>
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-sm">
          <p className="font-black">Ce mois-ci</p>
          <p>Ventes comptées : <b>{d.ventes}</b></p>
          <p>Plafond mensuel restant : <b>{fmt(restant)} F</b> sur {fmt(d.mois_plafond)} F</p>
        </section>
        <p className="text-[11px] leading-relaxed text-slate-500 px-1">
          Un gain devient disponible quand la vente est terminée. Il est versé par l'équipe, qui confirme chaque paiement. Aucun gain n'est garanti : il dépend des ventes réelles réalisées avec ton lien.
        </p>
      </div>
    </main>
  )
}
