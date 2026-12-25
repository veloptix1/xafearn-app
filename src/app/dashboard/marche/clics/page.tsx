'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import MarcheShell from '@/components/MarcheShell'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' F'

/** Studio « Mon lien » : clics, ventes, taux de conversion et gains d'affiliation. */
export default function MarcheClics() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [s, setS] = useState<any>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data } = await supabase.rpc('market_affiliate_stats')
      setS(data)
    })()
  }, [supabase, router])

  const copy = async () => {
    if (!s?.code) return
    const text = `Découvre le Market XAFEARN avec mon code ${s.code} : https://www.getagriculture.store/dashboard/marche?ref=${s.code}`
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* presse-papier indisponible */ }
  }

  if (!s) return <MarcheShell title="Mon lien"><div className="py-16 flex justify-center"><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div></MarcheShell>

  return (
    <MarcheShell title="Mon lien">
      <section className="rounded-3xl p-5 text-white shadow-xl m-pop" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
        <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Ton code</p>
        <p className="text-3xl font-black tracking-widest mt-1 m-float">{s.code || '—'}</p>
        <button onClick={copy} className="mt-4 w-full py-3 rounded-2xl bg-white text-indigo-900 font-black active:scale-95 transition">{copied ? 'Copié ✓' : 'Copier mon lien'}</button>
      </section>
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 p-4 m-pop"><p className="text-[11px] text-slate-500">Clics</p><p className="text-xl font-black">{s.clics}</p><p className="text-[10px] text-slate-400">{s.clics_30j} sur 30 jours</p></div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4 m-pop"><p className="text-[11px] text-slate-500">Ventes</p><p className="text-xl font-black">{s.ventes}</p><p className="text-[10px] text-slate-400">conversion {s.taux} %</p></div>
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 m-pop"><p className="text-[11px] text-emerald-700">Gains versés</p><p className="text-lg font-black">{fmt(s.gains)}</p></div>
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 m-pop"><p className="text-[11px] text-amber-700">En attente</p><p className="text-lg font-black">{fmt(s.en_attente)}</p></div>
      </section>
      <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
        <p className="font-black text-sm">Par annonce</p>
        {(s.par_annonce || []).length === 0 && <p className="text-sm text-slate-500">Partage ton lien pour voir les clics ici.</p>}
        {(s.par_annonce || []).map((a: any, i: number) => (
          <div key={i} className="flex items-center gap-3">
            <span className="flex-1 truncate text-sm">{a.titre}</span>
            <span className="text-xs font-black text-sky-700">{a.clics} clic(s)</span>
          </div>
        ))}
      </section>
      <p className="text-[11px] text-slate-500 px-1">Une vente compte si l’acheteur a cliqué sur ton lien dans les 30 jours. Tu ne peux pas être ton propre affilié.</p>
    </MarcheShell>
  )
}
