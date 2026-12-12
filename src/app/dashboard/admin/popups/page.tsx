'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Row = { id?: string; title: string; body: string; button_label: string; button_url: string; frequency: 'once' | 'daily' | 'always'; active: boolean; ends_at?: string | null }
const EMPTY: Row = { title: '', body: '', button_label: 'Ouvrir', button_url: 'https://', frequency: 'daily', active: true, ends_at: null }
const FREQ: Record<string, string> = { once: 'Une seule fois', daily: 'Une fois par jour', always: 'À chaque ouverture' }

export default function AdminPopupsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [list, setList] = useState<Row[]>([])
  const [form, setForm] = useState<Row>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_popups_list')
    setList(Array.isArray(data) ? data : [])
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

  async function save() {
    if (!form.title.trim()) return showMsg('Le titre est obligatoire.')
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_popup_save', { p: { ...form, title: form.title.trim() } })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    setForm(EMPTY)
    showMsg('Pop-up enregistré')
    await load()
  }

  async function remove(id: string) {
    if (!confirm('Supprimer ce pop-up ?')) return
    const { data, error } = await supabase.rpc('admin_popup_delete', { p_id: id })
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Pop-up supprimé')
    await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Pop-ups</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="font-black text-sm">{form.id ? 'Modifier le pop-up' : 'Nouveau pop-up'}</p>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Titre" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={3} placeholder="Texte (facultatif)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          <input value={form.button_label} onChange={(e) => setForm({ ...form, button_label: e.target.value })} placeholder="Texte du bouton" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          <input value={form.button_url} onChange={(e) => setForm({ ...form, button_url: e.target.value })} placeholder="Lien (https://…)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as Row['frequency'] })} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm">
            <option value="daily">Une fois par jour</option>
            <option value="once">Une seule fois</option>
            <option value="always">À chaque ouverture</option>
          </select>
          <label className="flex items-center justify-between text-sm">
            <span>Actif</span>
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={save} disabled={busy} className="py-3 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-50">Enregistrer</button>
            <button onClick={() => setForm(EMPTY)} className="py-3 bg-slate-100 font-bold rounded-xl">Vider</button>
          </div>
        </section>

        <section className="space-y-2">
          {list.length === 0 && <p className="text-sm text-slate-500 text-center py-6">Aucun pop-up.</p>}
          {list.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="font-black text-sm">{p.title}</p>
                <span className={`text-[10px] font-black px-2 py-1 rounded-full ${p.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{p.active ? 'Actif' : 'Inactif'}</span>
              </div>
              <p className="text-[11px] text-slate-500">{FREQ[p.frequency]}</p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setForm({ ...p, ends_at: p.ends_at ?? null })} className="py-2 bg-slate-100 font-bold rounded-xl text-sm">Modifier</button>
                <button onClick={() => remove(p.id as string)} className="py-2 bg-rose-50 text-rose-600 font-bold rounded-xl text-sm">Supprimer</button>
              </div>
            </div>
          ))}
        </section>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl">{toast}</div>}
    </main>
  )
}
