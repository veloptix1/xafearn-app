'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

/** Admin : réglages des revenus de monétisation et paiements (manuels). */
export default function AdminRevenusPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [o, setO] = useState<any>(null)
  const [cfg, setCfg] = useState({ enabled: true, boost_pct: 2, floor_fee_pct: 6, monthly_cap_fcfa: 50000 })
  const [msg, setMsg] = useState<string | null>(null)
  const show = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 3000) }

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_monet_revenue_overview')
    if (data) { setO(data); if (data.config) setCfg({ ...cfg, ...data.config }) }
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!(prof?.role === 'admin' || prof?.is_admin)) return router.replace('/dashboard')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  const save = async () => {
    const { data, error } = await supabase.rpc('admin_monet_revenue_save', { p: cfg })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Réglages enregistrés')
    await load()
  }
  const pay = async (userId: string, montant: number) => {
    if (!confirm(`Marquer ${fmt(montant)} F comme payés ? Envoie le paiement avant de confirmer.`)) return
    const { data, error } = await supabase.rpc('admin_monet_revenue_pay', { p_user: userId })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Paiement marqué')
    await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Revenus monétisation</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white border p-3"><p className="font-black">{fmt(o?.pending)} F</p><p className="text-[10px] text-slate-500">en attente</p></div>
          <div className="rounded-2xl bg-white border p-3"><p className="font-black text-emerald-700">{fmt(o?.available)} F</p><p className="text-[10px] text-slate-500">à payer</p></div>
          <div className="rounded-2xl bg-white border p-3"><p className="font-black">{fmt(o?.paid)} F</p><p className="text-[10px] text-slate-500">payé</p></div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="font-black text-sm">Réglages</p>
          <label className="flex items-center justify-between text-sm">Programme actif <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} /></label>
          <label className="block text-xs text-slate-600">Bonus sur chaque vente (% du prix, max 10)
            <input type="number" step="0.5" value={cfg.boost_pct} onChange={(e) => setCfg({ ...cfg, boost_pct: Number(e.target.value) })} className="mt-1 w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" /></label>
          <label className="block text-xs text-slate-600">Frais minimum gardés par la plateforme (%)
            <input type="number" step="0.5" value={cfg.floor_fee_pct} onChange={(e) => setCfg({ ...cfg, floor_fee_pct: Number(e.target.value) })} className="mt-1 w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" /></label>
          <label className="block text-xs text-slate-600">Plafond mensuel par membre (FCFA)
            <input type="number" value={cfg.monthly_cap_fcfa} onChange={(e) => setCfg({ ...cfg, monthly_cap_fcfa: Number(e.target.value) })} className="mt-1 w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" /></label>
          <p className="text-[11px] text-slate-500">Le bonus ne peut jamais faire descendre les frais de la plateforme sous le minimum.</p>
          <button onClick={save} className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-xl text-sm">Enregistrer</button>
        </section>

        <section className="space-y-2">
          <p className="font-black text-sm">À payer</p>
          {(o?.a_payer || []).length === 0 && <p className="text-sm text-slate-500">Rien à payer pour le moment.</p>}
          {(o?.a_payer || []).map((r: any) => (
            <div key={r.user_id} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-black text-sm truncate">{r.nom}</p>
                <p className="text-[11px] text-slate-500">{r.telephone || 'sans téléphone'}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-black">{fmt(r.montant)} F</p>
                <button onClick={() => pay(r.user_id, r.montant)} className="mt-1 px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-xs font-black">Marquer payé</button>
              </div>
            </div>
          ))}
        </section>
        {msg && <p className="text-center text-xs font-bold text-slate-600">{msg}</p>}
      </div>
    </main>
  )
}
