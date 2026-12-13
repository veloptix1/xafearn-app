'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Row = { id: string; nom: string; code: string; premium: boolean; parraine_par: string; invites_total: number; invites_premium: number; prochain_palier: string | null; reste_pour_palier: number | null }

export default function AdminParrainagePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<Row[]>([])

  const load = useCallback(async (q: string) => {
    const { data } = await supabase.rpc('admin_parrainage_overview', { p_search: q })
    setRows(Array.isArray(data) ? data : [])
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!(prof?.role === 'admin' || prof?.is_admin)) return router.replace('/dashboard')
      await load('')
      setLoading(false)
    })()
  }, [supabase, router, load])

  useEffect(() => {
    if (loading) return
    const t = setTimeout(() => { void load(search.trim()) }, 300)
    return () => clearTimeout(t)
  }, [search, loading, load])

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Suivi du parrainage</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Chercher un nom ou un code" className="w-full p-3 bg-white border border-slate-200 rounded-xl text-sm" />
        {rows.length === 0 && <p className="text-center text-sm text-slate-500 py-8">Aucun parrainage.</p>}
        {rows.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-black text-sm truncate">{r.nom}</p>
                <p className="text-[11px] text-slate-500">Code {r.code || '—'}{r.parraine_par ? ` · invité par ${r.parraine_par}` : ' · sans parrain'}</p>
              </div>
              <span className={`shrink-0 text-[10px] font-black px-2 py-1 rounded-full ${r.premium ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{r.premium ? 'Premium' : 'Non Premium'}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-2"><p className="font-black">{r.invites_total}</p><p className="text-[10px] text-slate-500">invités</p></div>
              <div className="rounded-xl bg-emerald-50 p-2"><p className="font-black text-emerald-700">{r.invites_premium}</p><p className="text-[10px] text-slate-500">Premium</p></div>
            </div>
            <p className="text-[11px] text-slate-600">
              {r.prochain_palier
                ? <>Prochain palier : <b>{r.prochain_palier}</b>, encore <b>{r.reste_pour_palier}</b> filleul(s) Premium.</>
                : <>Tous les paliers sont atteints.</>}
            </p>
          </div>
        ))}
      </div>
    </main>
  )
}
