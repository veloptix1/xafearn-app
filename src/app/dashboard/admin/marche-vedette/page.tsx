'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Feat = { id: string; listing_id: string; titre: string; message: string; position: number; active: boolean; ends_at: string | null }

/** Admin : annonces à la une sur l'accueil du Market (ordre, message, dates). */
export default function AdminMarcheVedette() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [list, setList] = useState<Feat[]>([])
  const [annonces, setAnnonces] = useState<any[]>([])
  const [form, setForm] = useState({ listing_id: '', message: '', position: 0, active: true, ends_at: '' })
  const [msg, setMsg] = useState<string | null>(null)
  const show = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 3000) }

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_market_featured_list')
    setList(Array.isArray(data) ? data : [])
    const { data: a } = await supabase.rpc('list_market', { p_kind: '', p_search: '', p_sort: 'new', p_limit: 100 })
    setAnnonces(Array.isArray(a) ? a : (a?.items || []))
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
    if (!form.listing_id) return show('Choisis une annonce.')
    const { data, error } = await supabase.rpc('admin_market_featured_save', { p: { ...form, ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null } })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Annonce à la une enregistrée')
    setForm({ listing_id: '', message: '', position: 0, active: true, ends_at: '' })
    await load()
  }
  const remove = async (id: string) => {
    if (!confirm('Retirer cette annonce de la une ?')) return
    await supabase.rpc('admin_market_featured_delete', { p_id: id }); await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Market : à la une</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-black text-sm">Ajouter à la une</p>
          <select value={form.listing_id} onChange={(e) => setForm({ ...form, listing_id: e.target.value })} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm">
            <option value="">Choisir une annonce</option>
            {annonces.map((a: any) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
          <input value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Message d'accroche" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value) })} placeholder="Ordre" className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            <input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
          </div>
          <button onClick={save} className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-xl text-sm">Enregistrer</button>
        </section>
        <section className="space-y-2">
          <p className="font-black text-sm">À la une ({list.length})</p>
          {list.map((f) => (
            <div key={f.id} className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="min-w-0"><p className="font-black text-sm truncate">{f.titre}</p><p className="text-[11px] text-slate-500 truncate">{f.message || '—'} · ordre {f.position}</p></div>
              <button onClick={() => remove(f.id)} className="text-xs font-black text-rose-600">Retirer</button>
            </div>
          ))}
        </section>
        {msg && <p className="text-center text-xs font-bold text-slate-600">{msg}</p>}
      </div>
    </main>
  )
}
