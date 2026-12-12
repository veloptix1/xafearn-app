'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Pay = { niveau: number; parrain: string; premium: boolean; montant: number; recevra: boolean }
type Req = { id: string; user_name: string; amount: number; balance: number; created_at: string; manual?: boolean; proof?: string | null; reference?: string | null; preview: { prix: number; parrains: Pay[] } }

const fmt = (n: number) => Number(n || 0).toLocaleString('fr-FR')
const LEVEL = ['', 'Parrain direct', 'Grand parrain', 'Arrière-grand parrain']

export default function AdminActivationsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState<Req[]>([])
  const [lpLink, setLpLink] = useState('')
  const [commis, setCommis] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState<Record<string, string>>({})
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_premium_requests')
    if (error) return showMsg('Erreur : ' + error.message)
    setItems(Array.isArray(data) ? data : [])
    const { data: lk } = await supabase.rpc('get_leekpay_link')
    setLpLink(lk || '')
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

  async function validate(r: Req) {
    const credited = r.preview.parrains.filter((p) => p.recevra).map((p) => `${LEVEL[p.niveau]} ${p.parrain} : +${fmt(p.montant)} FCFA`)
    const text = `Valider l'activation de ${r.user_name} (${fmt(r.amount)} FCFA débités) ?\n\n` + (credited.length ? 'Versements :\n' + credited.join('\n') : 'Aucun parrain Premium : pas de versement.')
    if (!confirm(text)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_validate_premium_request', { p_id: r.id, p_commissions: commis[r.id] ?? true })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(`Activation validée. ${credited.length ? 'Parrains crédités.' : 'Aucun parrain à créditer.'}`)
    void load()
  }

  async function reject(r: Req) {
    if (!confirm(`Refuser la demande de ${r.user_name} ? Son solde ne sera pas touché.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_reject_premium_request', { p_id: r.id, p_reason: reason[r.id] || null })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Demande refusée')
    void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Activations</h1>
        <span className="text-xs font-black bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full">{items.length} en attente</span>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-black text-slate-900">Lien de paiement LeekPay</p>
          <p className="text-[11px] text-slate-500">Tant que le webhook n&apos;est pas actif, les membres paient via ce lien. Tu valides ensuite à la main.</p>
          <input value={lpLink} onChange={(e) => setLpLink(e.target.value)} placeholder="https://leekpay.me/pay_..." className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-sky-500" />
          <button onClick={async () => { const { data, error } = await supabase.rpc('admin_set_leekpay_link', { p_link: lpLink }); showMsg(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Lien enregistré'); }} className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-xl text-sm">Enregistrer le lien</button>
        </section>
        {items.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucune demande en attente.</p>}

        {items.map((r) => (
          <section key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-black text-slate-900 truncate">{r.user_name}</p>
                <p className="text-[11px] text-slate-500">Solde : {fmt(r.balance)} FCFA · Demande : {new Date(r.created_at).toLocaleString('fr-FR')}</p>
              </div>
              <span className="shrink-0 text-xs font-black text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full">{fmt(r.amount)} F</span>
            </div>

            {r.manual && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs space-y-1">
                <p className="font-black text-amber-800">Paiement LeekPay manuel</p>
                <p className="text-amber-900">Référence du reçu fournie : <b>{r.proof || 'non fournie'}</b></p>
                <p className="text-amber-700">Vérifie ce montant et cette référence dans ton tableau LeekPay avant de valider.</p>
              </div>
            )}
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2">
              <p className="text-[11px] font-black text-slate-500 uppercase">Versements prévus aux parrains</p>
              {r.preview.parrains.length === 0 && <p className="text-xs text-slate-500">Aucun parrain : rien à verser.</p>}
              {r.preview.parrains.map((p) => (
                <div key={p.niveau} className="flex items-center justify-between text-xs">
                  <span className="text-slate-700">{LEVEL[p.niveau]} : <b>{p.parrain}</b>{!p.premium && <span className="text-slate-400"> (non Premium)</span>}</span>
                  <span className={`font-black ${p.recevra ? 'text-emerald-700' : 'text-slate-400'}`}>{p.recevra ? `+${fmt(p.montant)}` : '0'}</span>
                </div>
              ))}
            </div>

            <input value={reason[r.id] ?? ''} onChange={(e) => setReason((x) => ({ ...x, [r.id]: e.target.value }))} placeholder="Motif (si refus)" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                <input type="checkbox" checked={commis[r.id] ?? true} onChange={(e) => setCommis({ ...commis, [r.id]: e.target.checked })} />
                Distribuer les commissions aux parrains
              </label>
              <button disabled={busy} onClick={() => reject(r)} className="py-2.5 bg-rose-50 text-rose-600 border border-rose-200 font-bold rounded-xl text-sm disabled:opacity-50">Refuser</button>
              <button disabled={busy} onClick={() => validate(r)} className="py-2.5 bg-emerald-500 text-white font-black rounded-xl text-sm disabled:opacity-50">Valider</button>
            </div>
          </section>
        ))}
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
