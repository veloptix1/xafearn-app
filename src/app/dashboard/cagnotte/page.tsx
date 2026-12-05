'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function CagnottePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<any[]>([])
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)
  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('list_cagnottes')
    setItems(Array.isArray(data) ? data : [])
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  async function join(id: string) {
    const { data, error } = await supabase.rpc('cagnotte_join', { p_id: id })
    if (error || !data?.success) return flash(data?.error || error?.message || 'Participation impossible', false)
    flash('Tu participes ! Bonne chance 🍀'); void load()
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard" className="text-slate-500 bg-slate-100 p-2 rounded-full">←</Link>
        <h1 className="font-black text-slate-900">Cagnottes</h1>
      </header>
      {toast && <div className={`fixed top-3 left-1/2 -translate-x-1/2 z-[300] px-4 py-2 rounded-full text-xs font-bold shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>{toast.t}</div>}
      <div className="p-4 max-w-md mx-auto space-y-3">
        {items.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Aucune cagnotte pour le moment.</p>}
        {items.map((c) => (
          <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between gap-2"><p className="font-black text-slate-900">{c.title}</p><span className="text-[10px] font-black uppercase text-slate-500">{c.status === 'open' ? 'En cours' : c.status === 'drawn' ? 'Tirée' : 'Fermée'}</span></div>
            {c.description && <p className="text-xs text-slate-600">{c.description}</p>}
            <p className="text-[11px] text-slate-500">Entrée : {c.entry_jetons} jetons · {c.winners_count} gagnant(s) · {c.entries} participant(s)</p>
            {c.status === 'open' && !c.joined && <button onClick={() => join(c.id)} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl">Participer ({c.entry_jetons} jetons)</button>}
            {c.status === 'open' && c.joined && <p className="text-xs font-bold text-emerald-700">✅ Tu participes</p>}
            {c.status === 'drawn' && c.my_reward && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
                {c.my_reward.kind === 'winner' ? <p className="font-bold text-amber-800">🏆 Tu as gagné {c.my_reward.jetons} jetons (versés sur ton solde).</p>
                  : <p className="font-bold text-amber-800">🎁 {c.my_reward.item_title || 'Une récompense'} {c.my_reward.item_link && <a href={c.my_reward.item_link} target="_blank" rel="noopener noreferrer" className="underline">Ouvrir</a>}</p>}
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  )
}
