'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const fmt = (n: number) => Number(n || 0).toLocaleString('fr-FR')
const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'En attente', cls: 'bg-amber-100 text-amber-700' },
  validated: { label: 'Validée', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Refusée', cls: 'bg-rose-100 text-rose-700' },
}

export default function AdminRechargesPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [tab, setTab] = useState<'pending' | 'validated' | 'rejected' | 'settings'>('pending')
  const [list, setList] = useState<any[]>([])
  const [txs, setTxs] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})

  const [enabled, setEnabled] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [hasKey, setHasKey] = useState(false)
  const [minA, setMinA] = useState('100')
  const [maxA, setMaxA] = useState('1000000')

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    if (tab !== 'settings') {
      const { data, error } = await supabase.rpc('admin_list_payment_requests', { p_status: tab })
      if (error) return showMsg('Erreur : ' + error.message)
      setList(Array.isArray(data) ? data : [])
    }
  }, [supabase, tab])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      setLoading(false)
    })()
  }, [supabase, router])

  useEffect(() => { if (!loading) void load() }, [loading, load])

  useEffect(() => {
    if (loading) return
    (async () => {
      const { data } = await supabase.from('checkout_settings').select('enabled, min_amount, max_amount, api_key').eq('id', 1).maybeSingle()
      if (data) { setEnabled(data.enabled); setMinA(String(data.min_amount)); setMaxA(String(data.max_amount)); setHasKey(!!data.api_key) }
    })()
  }, [supabase, loading, tab])

  async function validate(id: string) {
    const tx = (txs[id] || '').trim()
    if (tx.length < 4) return showMsg('Saisis l\'identifiant de transaction SoleasPay.')
    if (!confirm('Confirmer ? Le solde du membre sera crédité. Vérifie d\'abord ce paiement dans ton tableau de bord SoleasPay.')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_validate_payment_request', { p_id: id, p_provider_tx: tx, p_note: notes[id] ?? null })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Recharge validée ✅')
    void load()
  }

  async function reject(id: string) {
    const reason = prompt('Motif du refus (affiché au membre) :') || ''
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_reject_payment_request', { p_id: id, p_reason: reason })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Demande refusée')
    void load()
  }

  async function saveSettings() {
    setBusy(true)
    const payload: any = { enabled, min_amount: parseInt(minA || '100', 10), max_amount: parseInt(maxA || '1000000', 10) }
    if (apiKey.trim()) payload.api_key = apiKey.trim()
    const { data, error } = await supabase.rpc('admin_save_checkout_settings', { p: payload })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    setApiKey('')
    showMsg('Réglages sauvegardés ✅')
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Recharges SoleasPay</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="flex gap-1.5 overflow-x-auto">
          {([['pending', 'En attente'], ['validated', 'Validées'], ['rejected', 'Refusées'], ['settings', 'Réglages']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold ${tab === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{l}</button>
          ))}
        </div>

        {tab === 'settings' ? (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
            <button type="button" onClick={() => setEnabled(!enabled)} className="w-full flex items-center justify-between gap-3 text-left">
              <span><span className="block text-sm font-bold text-slate-900">Paiement SoleasPay actif</span><span className="block text-[11px] text-slate-500">Affiché aux membres sur la page des jetons.</span></span>
              <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${enabled ? 'bg-emerald-500' : 'bg-slate-300'}`}><span className={`block w-5 h-5 bg-white rounded-full shadow transition ${enabled ? 'translate-x-5' : ''}`} /></span>
            </button>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Clé marchand Checkout</label>
              <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={hasKey ? 'Clé enregistrée (laisser vide pour ne pas la changer)' : 'Colle la clé SoleasPay'} className={input} />
              <p className="text-[10px] text-slate-500 mt-1">Utilise la clé prévue pour le Checkout, pas ta clé de gestion.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-bold text-slate-600 uppercase mb-1">Min (FCFA)</label><input inputMode="numeric" value={minA} onChange={(e) => setMinA(e.target.value)} className={input} /></div>
              <div><label className="block text-xs font-bold text-slate-600 uppercase mb-1">Max (FCFA)</label><input inputMode="numeric" value={maxA} onChange={(e) => setMaxA(e.target.value)} className={input} /></div>
            </div>
            <button onClick={saveSettings} disabled={busy} className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-50">{busy ? '…' : 'Sauvegarder'}</button>
          </div>
        ) : list.length === 0 ? (
          <p className="text-center text-sm text-slate-500 py-10">Aucune demande.</p>
        ) : list.map((r) => {
          const st = STATUS[r.status] ?? STATUS.pending
          return (
            <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-black text-slate-900">{fmt(r.amount)} FCFA</p>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
              </div>
              <p className="text-[11px] text-slate-500">{r.user_name} · {r.user_email || '—'}</p>
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-mono text-slate-700 break-all flex-1">Réf. {r.reference}</p>
                <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(r.reference); showMsg('Référence copiée ✅') } catch { showMsg('Copie impossible : sélectionne la référence') } }} className="shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-white">Copier</button>
              </div>
              {r.user_proof && <p className="text-[11px] text-sky-700">Reçu indiqué par le membre : {r.user_proof}</p>}
              <p className="text-[10px] text-slate-400">{new Date(r.created_at).toLocaleString('fr-FR')}</p>
              {r.provider_transaction && <p className="text-[11px] text-emerald-700">Transaction SoleasPay : {r.provider_transaction}</p>}
              {r.admin_note && <p className="text-[11px] text-slate-600">Note : {r.admin_note}</p>}
              {r.status === 'pending' && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <input value={txs[r.id] ?? ''} onChange={(e) => setTxs((t) => ({ ...t, [r.id]: e.target.value }))} placeholder="Identifiant de transaction SoleasPay" className={input} />
                  <input value={notes[r.id] ?? ''} onChange={(e) => setNotes((t) => ({ ...t, [r.id]: e.target.value }))} placeholder="Note interne (facultatif)" className={input} />
                  <div className="grid grid-cols-2 gap-2">
                    <button disabled={busy} onClick={() => reject(r.id)} className="py-2.5 bg-rose-50 text-rose-600 border border-rose-200 font-bold rounded-xl text-sm disabled:opacity-50">Refuser</button>
                    <button disabled={busy} onClick={() => validate(r.id)} className="py-2.5 bg-emerald-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Valider et créditer</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
