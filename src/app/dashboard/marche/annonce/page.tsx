'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import MarcheShell from '@/components/MarcheShell'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' F'

/** Fiche d'annonce : enregistre le clic si le lien est suivi (?ref=), attribue l'affilié, puis achète. */
export default function MarcheAnnonce() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [id, setId] = useState('')
  const [d, setD] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [code, setCode] = useState('')

  useEffect(() => {
    // Accepte #ID et les anciens liens de partage #p=ID
    const raw = window.location.hash.replace('#', '').trim()
    const lid = raw.startsWith('p=') ? raw.slice(2).split('&')[0] : raw
    setId(lid)
    const ref = new URLSearchParams(window.location.search).get('ref')
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      if (ref && lid) await supabase.rpc('market_track_click', { p_code: ref, p_listing: lid })
      const { data } = await supabase.rpc('get_market_listing', { p_id: lid })
      setD(data)
    })()
  }, [supabase, router])

  const buy = async () => {
    setBusy(true); setMsg(null)
    // Code saisi : prioritaire. Sinon, le dernier lien suivi dans les 30 jours.
    let aff: string | null = null
    if (code.trim()) {
      const { data: r, error: e } = await supabase.rpc('market_resolve_code', { p_listing: id, p_code: code.trim() })
      if (e || !r?.success) { setBusy(false); return setMsg(r?.error || e?.message || 'Code invalide') }
      aff = r.affiliate_id
    } else {
      const { data: a } = await supabase.rpc('market_attribution', { p_listing: id })
      aff = a || null
    }
    const { data, error } = await supabase.rpc('buy_listing', { p_id: id, p_affiliate: aff })
    setBusy(false)
    if (error || !data?.success) return setMsg(data?.error || error?.message || 'Achat impossible')
    setMsg('Achat confirmé. Le montant est en séquestre jusqu’à la livraison.')
  }

  const listing = d?.listing
  return (
    <MarcheShell title="Annonce">
      {!d && <div className="py-16 flex justify-center"><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>}
      {listing && (
        <>
          <section className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm m-pop space-y-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-600">{listing.kind}</p>
            <h2 className="font-black text-xl">{listing.title}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{listing.description}</p>
            <p className="text-2xl font-black">{fmt(listing.price_fcfa)}</p>
          </section>
          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
            <p className="font-black text-sm">Code du parrain (facultatif)</p>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex. A5E2AE" maxLength={12} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm tracking-widest font-black" />
            <p className="text-[11px] text-slate-500">Si quelqu'un t'a recommandé cette annonce, saisis son code.</p>
          </section>
          <button onClick={buy} disabled={busy} className="w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-black shadow-lg shadow-sky-500/30 active:scale-[0.98] transition disabled:opacity-50">
            {busy ? 'Achat en cours…' : 'Acheter'}
          </button>
          {msg && <p className="text-center text-xs font-bold text-slate-600 m-pop">{msg}</p>}
        </>
      )}
      <Link href="/dashboard/marche/liste" className="block text-center text-sm font-bold text-sky-700">← Retour aux catégories</Link>
    </MarcheShell>
  )
}
