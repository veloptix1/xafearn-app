'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Report = { id: string; reason: string; created_at: string; message_id: string; content: string | null; message_type: string; media_url: string | null; sender_name: string; reports: number }

export default function AdminSignalementsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState<Report[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_message_reports')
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

  async function resolve(id: string, action: 'dismiss' | 'delete_message') {
    if (action === 'delete_message' && !confirm('Supprimer définitivement ce message et son fichier ?')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_resolve_message_report', { p_report: id, p_action: action })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(action === 'delete_message' ? 'Message supprimé ✅' : 'Signalement classé')
    void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Messages signalés</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-3">
        {items.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucun signalement en attente.</p>}
        {items.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">De : {r.sender_name}</p>
              <span className="text-[10px] font-black bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">{r.reports} signalement{r.reports > 1 ? 's' : ''}</span>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-sm text-slate-800 whitespace-pre-wrap break-words">
              {r.message_type === 'text' ? (r.content || 'Message supprimé') : `[${r.message_type}] ${r.content || ''}`}
            </div>
            <p className="text-[11px] text-slate-500">Motif : {r.reason}</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button disabled={busy} onClick={() => resolve(r.id, 'dismiss')} className="py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl text-sm disabled:opacity-50">Classer sans suite</button>
              <button disabled={busy} onClick={() => resolve(r.id, 'delete_message')} className="py-2.5 bg-rose-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Supprimer le message</button>
            </div>
          </div>
        ))}
      </div>
      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
