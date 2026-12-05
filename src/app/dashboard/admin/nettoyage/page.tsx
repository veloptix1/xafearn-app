'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Item = { key: string; label: string; description: string; enabled: boolean; days: number; last_run_at: string | null; last_deleted: number; pending: number }
const input = 'w-20 p-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-center outline-none focus:border-sky-500'

export default function AdminNettoyagePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [toast, setToast] = useState<string | null>(null)

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_retention_overview')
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

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)))

  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_retention_save', {
      p: { items: items.map((i) => ({ key: i.key, enabled: i.enabled, days: i.days })) },
    })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages enregistrés ✅')
    void load()
  }

  async function runNow(key: string | null) {
    const label = key ? items.find((i) => i.key === key)?.label : 'tous les types activés'
    const count = key ? items.find((i) => i.key === key)?.pending ?? 0 : items.filter((i) => i.enabled).reduce((a, i) => a + i.pending, 0)
    if (!confirm(`Supprimer DÉFINITIVEMENT ${count} élément(s) (${label}) ? Cette action ne peut pas être annulée.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_retention_run', { p_key: key })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(`${data.deleted} élément(s) supprimé(s) ✅`)
    void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const total = items.filter((i) => i.enabled).reduce((a, i) => a + i.pending, 0)

  return (
    <main className="min-h-screen bg-slate-50 pb-28">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Nettoyage</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[12px] text-amber-900 leading-relaxed">
          ⚠️ Les suppressions sont <b>définitives</b>. Les paiements, retraits, le grand livre et les commandes ne sont jamais supprimés ici.
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase">À supprimer (types activés)</p>
            <p className="text-2xl font-black text-slate-900">{total}</p>
          </div>
          <button disabled={busy || total === 0} onClick={() => runNow(null)} className="px-4 py-3 bg-rose-500 text-white font-bold rounded-xl text-sm disabled:opacity-40">Nettoyer maintenant</button>
        </div>

        {items.map((i) => (
          <section key={i.key} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-black text-sm text-slate-900">{i.label}</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">{i.description}</p>
              </div>
              <button type="button" onClick={() => update(i.key, { enabled: !i.enabled })} className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${i.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${i.enabled ? 'translate-x-5' : ''}`} />
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                Garder
                <input inputMode="numeric" value={i.days} onChange={(e) => update(i.key, { days: parseInt(e.target.value.replace(/\D/g, '') || '1', 10) })} className={input} />
                jours
              </label>
              <span className="text-[11px] text-slate-500">{i.pending} à supprimer</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>{i.last_run_at ? `Dernier nettoyage : ${new Date(i.last_run_at).toLocaleString('fr-FR')} (${i.last_deleted})` : 'Jamais nettoyé'}</span>
              <button disabled={busy || i.pending === 0} onClick={() => runNow(i.key)} className="text-rose-600 font-bold disabled:opacity-40">Supprimer ces {i.pending}</button>
            </div>
          </section>
        ))}

        <button onClick={save} disabled={busy} className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl shadow-md disabled:opacity-50">{busy ? '…' : 'Enregistrer les réglages'}</button>
        <p className="text-[11px] text-slate-500 text-center leading-relaxed">Un nettoyage automatique tourne chaque nuit (vers 3 h 30) pour les types activés. Il faut l&apos;extension pg_cron.</p>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
