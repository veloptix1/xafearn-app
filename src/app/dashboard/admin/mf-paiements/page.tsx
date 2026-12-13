'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Row = { id: string; nom: string; telephone: string | null; montant: number; type: string; statut: string; created_at: string; paid_at: string | null; reference: string }
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

export default function AdminMfPaiementsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<'pending' | 'paid' | 'all'>('pending')
  const [rows, setRows] = useState<Row[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async (s: string) => {
    const { data } = await supabase.rpc('admin_mf_list', { p_status: s })
    setRows(Array.isArray(data) ? data : [])
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!(prof?.role === 'admin' || prof?.is_admin)) return router.replace('/dashboard')
      await load('pending')
      setLoading(false)
    })()
  }, [supabase, router, load])

  useEffect(() => { if (!loading) void load(status) }, [status, loading, load])

  async function confirm(id: string) {
    if (!confirm('Confirmer ce paiement ? Vérifie-le d\'abord dans MoneyFusion.')) return
    const { data, error } = await supabase.rpc('admin_mf_confirm', { p_id: id })
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Paiement confirmé et crédité')
    await load(status)
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Paiements MoneyFusion</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {(['pending', 'paid', 'all'] as const).map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`py-2.5 rounded-xl text-xs font-bold ${status === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>
              {s === 'pending' ? 'En attente' : s === 'paid' ? 'Payés' : 'Tous'}
            </button>
          ))}
        </div>
        {rows.length === 0 && <p className="text-center text-sm text-slate-500 py-8">Aucun paiement.</p>}
        {rows.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-black text-sm truncate">{r.nom}</p>
                <p className="text-[11px] text-slate-500">{r.telephone || 'sans téléphone'} · réf. {r.reference}</p>
              </div>
              <p className="font-black text-sm shrink-0">{fmt(r.montant)} F</p>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500">{r.type === 'activation' ? 'Activation Premium' : 'Recharge'} · {new Date(r.created_at).toLocaleString('fr-FR')}</span>
              <span className={`font-black ${r.statut === 'paid' ? 'text-emerald-700' : r.statut === 'failed' ? 'text-rose-600' : 'text-amber-600'}`}>
                {r.statut === 'paid' ? 'Payé' : r.statut === 'failed' ? 'Échoué' : 'En attente'}
              </span>
            </div>
            {r.statut === 'pending' && (
              <button onClick={() => confirm(r.id)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-white font-black text-sm">Confirmer le paiement</button>
            )}
          </div>
        ))}
      </div>
      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl">{toast}</div>}
    </main>
  )
}
