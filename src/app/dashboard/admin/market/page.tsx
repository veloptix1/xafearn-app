'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const lab = 'block text-xs font-bold text-slate-600 uppercase mb-1'
const fmt = (n: number) => Number(n || 0).toLocaleString('fr-FR')

function Toggle({ value, onChange, text, hint }: { value: boolean; onChange: (v: boolean) => void; text: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className="w-full flex items-center justify-between gap-3 text-left">
      <span>
        <span className="block text-sm font-bold text-slate-900">{text}</span>
        {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
      </span>
      <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${value ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${value ? 'translate-x-5' : ''}`}></span>
      </span>
    </button>
  )
}

export default function AdminMarketPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [tab, setTab] = useState<'review' | 'disputes' | 'settings'>('review')
  const [data, setData] = useState<any>({ pending: [], disputes: [], stats: {}, settings: null })
  const [reason, setReason] = useState<Record<string, string>>({})

  const [enabled, setEnabled] = useState(true)
  const [premiumRequired, setPremiumRequired] = useState(true)
  const [fee, setFee] = useState('10')
  const [affMax, setAffMax] = useState('30')
  const [escrow, setEscrow] = useState('72')
  const [maxListings, setMaxListings] = useState('30')

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2800) }

  const load = useCallback(async () => {
    const { data: res, error } = await supabase.rpc('admin_market_overview')
    if (error || !res) return showMsg('Erreur : ' + (error?.message || 'données introuvables'))
    setData(res)
    const s = res.settings || {}
    setEnabled(s.enabled); setPremiumRequired(s.premium_required); setFee(String(s.fee_pct)); setAffMax(String(s.affiliate_max_pct))
    setEscrow(String(s.escrow_hours)); setMaxListings(String(s.max_active_listings))
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  async function moderate(id: string, action: 'approve' | 'reject') {
    setBusy(true)
    const { data: res, error } = await supabase.rpc('admin_moderate_listing', { p_id: id, p_action: action, p_reason: reason[id] ?? null })
    setBusy(false)
    if (error || !res?.success) return showMsg('Erreur : ' + (error?.message || res?.error))
    showMsg(action === 'approve' ? 'Annonce publiée ✅' : 'Annonce refusée')
    void load()
  }

  async function resolve(orderId: string, decision: 'refund' | 'release') {
    if (!confirm(decision === 'refund' ? 'Rembourser l\'acheteur ?' : 'Libérer le paiement au vendeur ?')) return
    setBusy(true)
    const { data: res, error } = await supabase.rpc('admin_resolve_dispute', { p_order: orderId, p_decision: decision })
    setBusy(false)
    if (error || !res?.success) return showMsg('Erreur : ' + (error?.message || res?.error))
    showMsg('Litige tranché ✅')
    void load()
  }

  async function saveSettings() {
    setBusy(true)
    const { data: res, error } = await supabase.rpc('admin_save_market_settings', {
      p: {
        enabled, premium_required: premiumRequired, fee_pct: parseInt(fee || '0', 10), affiliate_max_pct: parseInt(affMax || '0', 10),
        escrow_hours: parseInt(escrow || '1', 10), max_active_listings: parseInt(maxListings || '1', 10),
      },
    })
    setBusy(false)
    if (error || !res?.success) return showMsg('Erreur : ' + (error?.message || res?.error))
    showMsg('Réglages sauvegardés ✅')
    void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const s = data.stats || {}
  const TABS: [typeof tab, string][] = [['review', `À valider${data.pending?.length ? ` (${data.pending.length})` : ''}`], ['disputes', `Litiges${data.disputes?.length ? ` (${data.disputes.length})` : ''}`], ['settings', 'Réglages']]

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Market</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[
            { l: 'Annonces publiées', v: s.approved ?? 0 }, { l: 'Commandes', v: s.orders ?? 0 },
            { l: 'Volume (FCFA)', v: fmt(s.volume ?? 0) }, { l: 'Tes frais', v: fmt(s.fees ?? 0) },
            { l: 'Bloqué en séquestre', v: fmt(s.held ?? 0) },
          ].map((x) => (
            <div key={x.l} className="bg-white border border-slate-200 rounded-2xl py-3 text-center shadow-sm">
              <p className="text-lg font-black text-slate-900">{x.v}</p>
              <p className="text-[9px] font-bold text-slate-500 uppercase px-1">{x.l}</p>
            </div>
          ))}
        </div>

        <div className="flex gap-1.5">
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex-1 px-3 py-2 rounded-full text-xs font-bold ${tab === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{label}</button>
          ))}
        </div>

        {tab === 'review' && (
          <div className="space-y-3">
            {(data.pending || []).length === 0 && <p className="text-center text-sm text-slate-500 py-10">Rien à valider 🎉</p>}
            {(data.pending || []).map((l: any) => (
              <div key={l.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between gap-2">
                  <p className="font-black text-sm text-slate-900">{l.title}</p>
                  <span className="text-[10px] font-black text-slate-500">{l.kind}</span>
                </div>
                <p className="text-[11px] text-slate-500">Vendeur : {l.seller} · {fmt(l.price_fcfa)} F · affiliation {l.affiliate_pct}%</p>
                {l.description && <p className="text-xs text-slate-700 whitespace-pre-wrap">{l.description}</p>}
                {l.included && <p className="text-xs text-slate-600 whitespace-pre-wrap"><b>Inclus :</b> {l.included}</p>}
                {l.demo_url && <a href={l.demo_url} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-600 underline break-all">{l.demo_url}</a>}
                {(l.images || []).length > 0 && (
                  <div className="grid grid-cols-3 gap-1">{l.images.map((src: string) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt="" className="w-full h-16 object-cover rounded-lg bg-slate-100" />
                  ))}</div>
                )}
                <input value={reason[l.id] ?? ''} onChange={(e) => setReason((r) => ({ ...r, [l.id]: e.target.value }))} placeholder="Motif (si refus)" className={input} />
                <div className="flex gap-2">
                  <button disabled={busy} onClick={() => moderate(l.id, 'approve')} className="flex-1 py-2.5 bg-emerald-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Publier</button>
                  <button disabled={busy} onClick={() => moderate(l.id, 'reject')} className="flex-1 py-2.5 bg-rose-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Refuser</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'disputes' && (
          <div className="space-y-3">
            {(data.disputes || []).length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucun litige en cours.</p>}
            {(data.disputes || []).map((d: any) => (
              <div key={d.id} className="bg-white border border-rose-200 rounded-2xl p-4 space-y-2">
                <p className="font-black text-sm text-slate-900">{d.title}</p>
                <p className="text-[11px] text-slate-500">Acheteur : {d.buyer} · Vendeur : {d.seller} · {fmt(d.price)} F</p>
                <p className="text-xs text-slate-700 bg-rose-50 rounded-xl p-3 whitespace-pre-wrap">{d.reason}</p>
                <div className="flex gap-2">
                  <button disabled={busy} onClick={() => resolve(d.id, 'refund')} className="flex-1 py-2.5 bg-slate-900 text-white font-bold rounded-xl text-sm disabled:opacity-50">Rembourser l&apos;acheteur</button>
                  <button disabled={busy} onClick={() => resolve(d.id, 'release')} className="flex-1 py-2.5 bg-emerald-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Payer le vendeur</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'settings' && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
            <Toggle value={enabled} onChange={setEnabled} text="Market ouvert" hint="Fermé : plus d'achats ni de publications." />
            <Toggle value={premiumRequired} onChange={setPremiumRequired} text="Publication réservée aux comptes activés" hint="Recommandé. Le contrôle est fait côté serveur." />
            <div className="grid grid-cols-2 gap-3">
              <div><label className={lab}>Tes frais %</label><input type="number" min="0" max="50" value={fee} onChange={(e) => setFee(e.target.value)} className={input} /></div>
              <div><label className={lab}>Affiliation max %</label><input type="number" min="0" max="50" value={affMax} onChange={(e) => setAffMax(e.target.value)} className={input} /></div>
              <div><label className={lab}>Séquestre (heures)</label><input type="number" min="1" max="720" value={escrow} onChange={(e) => setEscrow(e.target.value)} className={input} /></div>
              <div><label className={lab}>Annonces max / vendeur</label><input type="number" min="1" max="500" value={maxListings} onChange={(e) => setMaxListings(e.target.value)} className={input} /></div>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">Les frais et l&apos;affiliation s&apos;appliquent aux nouveaux achats. Les achats en cours gardent leurs conditions.</p>
            <button onClick={saveSettings} disabled={busy} className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl shadow-md disabled:opacity-50">{busy ? 'Enregistrement…' : 'Sauvegarder'}</button>
          </div>
        )}
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
