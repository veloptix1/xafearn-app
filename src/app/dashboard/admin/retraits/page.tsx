'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type W = { id: string; amount: number; status: string; created_at: string; user_name: string; phone: string | null }
const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

export default function AdminRetraitsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState<W[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_withdrawals', { p_status: 'pending' })
    if (error) return showMsg('Erreur : ' + error.message)
    setItems(Array.isArray(data) ? data : [])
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

  async function decide(w: W, action: 'paid' | 'rejected') {
    const text = action === 'paid'
      ? `Confirmer que ${fmt(w.amount)} F ont été envoyés à ${w.user_name} (${w.phone || 'pas de numéro'}) ?`
      : `Refuser le retrait de ${fmt(w.amount)} F ? Le montant sera rendu au solde de ${w.user_name}.`
    if (!confirm(text)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_decide_withdrawal', { p_id: w.id, p_action: action, p_note: null })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(action === 'paid' ? 'Marqué comme envoyé' : 'Retrait refusé, montant rendu')
    void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Retraits</h1>
        <span className="text-xs font-black bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full">{items.length} en attente</span>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-3">
        <p className="text-[12px] text-slate-500 leading-relaxed">Le montant est déjà bloqué. Envoie l&apos;argent par mobile money, puis marque la demande « envoyée ». En cas de refus, le montant est rendu au membre.</p>
        {items.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucune demande en attente.</p>}
        {items.map((w) => (
          <section key={w.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-black text-slate-900 truncate">{w.user_name}</p>
                <p className="text-[11px] text-slate-500 font-mono truncate">{w.phone || 'Pas de numéro'}</p>
                <p className="text-[11px] text-slate-400">{new Date(w.created_at).toLocaleString('fr-FR')}</p>
              </div>
              <span className="shrink-0 text-sm font-black text-sky-700 bg-sky-50 px-3 py-1.5 rounded-full">{fmt(w.amount)} F</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button disabled={busy} onClick={() => decide(w, 'rejected')} className="py-2.5 bg-rose-50 text-rose-600 border border-rose-200 font-bold rounded-xl text-sm disabled:opacity-50">Refuser</button>
              <button disabled={busy} onClick={() => decide(w, 'paid')} className="py-2.5 bg-emerald-500 text-white font-black rounded-xl text-sm disabled:opacity-50">Envoyé</button>
            </div>
          </section>
        ))}
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
