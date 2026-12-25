'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import MarcheShell from '@/components/MarcheShell'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' F'
const CATS = [['', 'Toutes'], ['formation', 'Formations'], ['site', 'Sites web'], ['app', 'Applications'], ['groupe', 'Groupes WhatsApp'], ['chaine', 'Chaînes Telegram']]

/** Liste des annonces, filtrable par catégorie et recherche. */
export default function MarcheListe() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<any[] | null>(null)

  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('kind') || ''
    setKind(k)
    supabase.auth.getSession().then(({ data: { session } }) => { if (!session) router.replace('/login') })
  }, [supabase, router])

  useEffect(() => {
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('list_market', { p_kind: kind, p_search: q, p_sort: 'new', p_limit: 60 })
      setItems(Array.isArray(data) ? data : (data?.items || []))
    }, 250)
    return () => clearTimeout(t)
  }, [kind, q, supabase])

  return (
    <MarcheShell title="Catégories">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une annonce" className="w-full p-3 bg-white border border-slate-200 rounded-2xl text-sm shadow-sm" />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {CATS.map(([v, l]) => (
          <button key={v} onClick={() => setKind(v)} className={`shrink-0 px-4 py-2 rounded-full text-xs font-black transition ${kind === v ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>
      {items === null && <div className="py-10 flex justify-center"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>}
      {items && items.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucune annonce dans cette catégorie.</p>}
      <div className="space-y-3">
        {(items || []).map((n: any, i: number) => (
          <Link key={n.id} href={`/dashboard/marche/annonce#${n.id}`} className="block rounded-2xl bg-white border border-slate-200 p-4 shadow-sm active:scale-[0.98] transition m-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
            <div className="flex justify-between gap-2"><p className="font-black text-sm truncate">{n.title}</p><p className="font-black text-sm shrink-0">{fmt(n.price_fcfa)}</p></div>
            <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{n.description}</p>
          </Link>
        ))}
      </div>
    </MarcheShell>
  )
}
