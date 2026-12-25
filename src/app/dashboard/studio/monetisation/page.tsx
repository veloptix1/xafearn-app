'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Rule = { id: string; text: string; auto: boolean; target: number | null; current: number | null; ok: boolean }
type Cond = { id: string; title: string; rules: Rule[] }

/** Page membre : progression vers la monétisation et demande. */
export default function MonetisationPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [d, setD] = useState<any>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('monet_me')
    setD(data)
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  const request = async () => {
    const { data, error } = await supabase.rpc('monet_request')
    if (error || !data?.success) return setMsg(data?.error || error?.message || 'Demande impossible')
    setMsg('Demande envoyée. L’équipe examine ton profil.')
    await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return <div className="p-6 text-center text-sm text-slate-500">Impossible de charger ta monétisation.</div>

  const allOk = (d.conditions as Cond[]).every((c) => c.rules.every((r) => r.ok))
  const statusText: Record<string, string> = { none: 'Non demandée', pending: 'En cours d’examen', approved: 'Monétisation activée', rejected: 'Non retenue' }

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/profil" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Monétisation</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="rounded-3xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
          <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Statut</p>
          <p className="text-xl font-black mt-1">{statusText[d.status] || d.status}</p>
          <p className="text-sm text-sky-50 mt-2">Personnes invitées : <b>{d.invites_total}</b> sur {d.monetize_min_invites} requises</p>
        </section>

        {d.status === 'approved' && (
          <Link href="/dashboard/studio/revenus" className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <span className="font-black text-sm">Mes revenus</span><span className="text-emerald-700 font-black">›</span>
          </Link>
        )}
        {(d.conditions as Cond[]).map((c, i) => {
          const done = c.rules.filter((r) => r.ok).length
          return (
            <section key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-black text-sm">{i + 1}. {c.title}</p>
                <span className="text-[11px] font-bold text-slate-500">{done}/{c.rules.length}</span>
              </div>
              <ul className="space-y-2">
                {c.rules.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 text-sm">
                    <span className={`mt-0.5 w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[11px] font-black ${r.ok ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>{r.ok ? '✓' : ''}</span>
                    <span className="flex-1">
                      {r.text}
                      {r.auto && r.target != null && <span className="block text-[11px] text-slate-500">{Math.min(r.current ?? 0, r.target)} / {r.target}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}

        {d.status !== 'approved' && d.status !== 'pending' && (
          <button onClick={request} disabled={!allOk && !d.is_admin} className="w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-black shadow-lg disabled:opacity-40">
            {allOk || d.is_admin ? 'Demander la monétisation' : 'Remplis toutes les règles pour demander'}
          </button>
        )}
        {msg && <p className="text-center text-xs font-bold text-slate-600">{msg}</p>}
      </div>
    </main>
  )
}
