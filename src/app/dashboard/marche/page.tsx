'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import MarcheShell from '@/components/MarcheShell'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' F'
const KIND: Record<string, string> = { formation: 'Formations', site: 'Sites web', app: 'Applications', groupe: 'Groupes WhatsApp', chaine: 'Chaînes Telegram' }

/** Accueil du Market : vitrine animée, catégories, nouveautés, plus vendues. */
export default function MarcheAccueil() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [d, setD] = useState<any>(null)
  const [slide, setSlide] = useState(0)

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data } = await supabase.rpc('market_home')
      setD(data)
    })()
  }, [supabase, router])

  const vitrine = d?.vitrine || []
  useEffect(() => {
    if (vitrine.length < 2) return
    const t = setInterval(() => setSlide((s) => (s + 1) % vitrine.length), 4500)
    return () => clearInterval(t)
  }, [vitrine.length])

  if (!d) return <MarcheShell title="Accueil"><div className="py-16 flex justify-center"><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div></MarcheShell>

  return (
    <MarcheShell title="Accueil">
      {vitrine.length > 0 && (
        <section className="relative overflow-hidden rounded-3xl text-white shadow-xl m-pop" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
          {vitrine.map((v: any, i: number) => (
            <Link key={v.id} href={`/dashboard/marche/annonce#${v.id}`} className={`block p-6 transition-opacity duration-700 ${i === slide ? 'opacity-100 relative' : 'opacity-0 absolute inset-0 pointer-events-none'}`}>
              <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">À la une</p>
              <p className="text-xl font-black mt-2 m-float">{v.titre}</p>
              <p className="text-sm text-sky-50 mt-1">{v.message || 'Découvre cette annonce'}</p>
              <p className="text-2xl font-black mt-4">{fmt(v.prix)}</p>
            </Link>
          ))}
          <div className="absolute bottom-3 right-5 flex gap-1.5">
            {vitrine.map((_: any, i: number) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === slide ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`} />)}
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3">
        {(d.categories || []).map((c: any, i: number) => (
          <Link key={c.kind} href={`/dashboard/marche/liste?kind=${c.kind}`} className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm m-pop active:scale-95 transition" style={{ animationDelay: `${i * 60}ms` }}>
            <p className="font-black text-sm">{KIND[c.kind] || c.kind}</p>
            <p className="text-[11px] text-slate-500 mt-1">{c.nombre} annonce(s)</p>
          </Link>
        ))}
      </section>

      <p className="rounded-2xl bg-white border border-slate-200 p-4 text-sm">Ventes ce mois-ci : <b className="text-sky-700">{d.ventes_du_mois}</b></p>

      <section className="space-y-3">
        <p className="font-black">Nouveautés</p>
        <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
          {(d.nouveautes || []).map((n: any) => (
            <Link key={n.id} href={`/dashboard/marche/annonce#${n.id}`} className="min-w-[180px] rounded-2xl bg-white border border-slate-200 p-4 shadow-sm active:scale-95 transition m-pop">
              <p className="text-[10px] font-black text-sky-600">{KIND[n.categorie] || n.categorie}</p>
              <p className="font-black text-sm mt-1 line-clamp-2">{n.titre}</p>
              <p className="text-sm font-black mt-2">{fmt(n.prix)}</p>
            </Link>
          ))}
          {(d.nouveautes || []).length === 0 && <p className="text-sm text-slate-500">Aucune annonce pour le moment.</p>}
        </div>
      </section>

      <section className="space-y-3">
        <p className="font-black">Les plus vendues</p>
        {(d.plus_vendues || []).map((n: any, i: number) => (
          <Link key={n.id} href={`/dashboard/marche/annonce#${n.id}`} className="flex items-center gap-3 rounded-2xl bg-white border border-slate-200 p-3 m-up active:scale-[0.98] transition" style={{ animationDelay: `${i * 50}ms` }}>
            <span className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white font-black flex items-center justify-center">{i + 1}</span>
            <span className="flex-1 min-w-0"><span className="block font-black text-sm truncate">{n.titre}</span><span className="block text-[11px] text-slate-500">{n.ventes} vente(s)</span></span>
            <span className="font-black text-sm">{fmt(n.prix)}</span>
          </Link>
        ))}
      </section>
    </MarcheShell>
  )
}
