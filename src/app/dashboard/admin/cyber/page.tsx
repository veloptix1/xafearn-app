'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function AdminCyberPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [publishNum, setPublishNum] = useState('')
  const [stats, setStats] = useState({ total: 300, published: 0 })
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = async () => {
    const { data: cfg } = await supabase.from('economy_settings').select('value').eq('key', 'cyber_lab').maybeSingle()
    setEnabled(!!cfg?.value?.enabled)
    const { count } = await supabase.from('hack_levels').select('num', { count: 'exact', head: true }).eq('status', 'published')
    setStats({ total: 300, published: count ?? 0 })
  }

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      await load()
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save(patch: any) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_hack_save', { p: patch })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Enregistré')
    await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-950"><div className="w-8 h-8 border-4 border-emerald-900 border-t-emerald-400 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-[#05080F] text-white pb-24">
      <header className="flex items-center gap-3 px-4 py-4 border-b border-emerald-500/20">
        <Link href="/dashboard/admin" className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-emerald-400 font-mono">←</Link>
        <h1 className="font-mono font-bold text-emerald-300">admin · cyber lab</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="rounded-2xl border border-emerald-500/20 p-4 space-y-3">
          <button onClick={() => save({ enabled: !enabled })} disabled={busy} className="w-full flex items-center justify-between">
            <span className="text-left">
              <span className="block font-bold text-sm">Univers Cyber Lab</span>
              <span className="block text-[11px] text-white/50">{enabled ? 'Ouvert aux membres (bouton visible sur le tableau de bord)' : 'Fermé : invisible pour les membres'}</span>
            </span>
            <span className={`w-12 h-7 rounded-full p-1 transition ${enabled ? 'bg-emerald-500' : 'bg-white/20'}`}><span className={`block w-5 h-5 rounded-full bg-white transition ${enabled ? 'translate-x-5' : ''}`} /></span>
          </button>
        </section>

        <section className="rounded-2xl border border-emerald-500/20 p-4 space-y-3">
          <p className="font-bold text-sm">Niveaux</p>
          <p className="text-[12px] text-white/50 font-mono">{stats.published} publié(s) sur {stats.total}. Les niveaux se débloquent dans l&apos;ordre ; l&apos;admin peut tous les ouvrir.</p>
          <div className="flex gap-2">
            <input inputMode="numeric" value={publishNum} onChange={(e) => setPublishNum(e.target.value.replace(/\D/g, ''))} placeholder="Numéro (1 à 300)" className="flex-1 bg-white/5 rounded-xl px-3 py-2.5 font-mono text-sm outline-none focus:ring-1 focus:ring-emerald-500" />
            <button onClick={() => save({ publish_num: parseInt(publishNum || '0', 10) })} disabled={busy || !publishNum} className="px-4 rounded-xl bg-emerald-500 text-[#05080F] font-black text-sm disabled:opacity-40">Publier</button>
          </div>
          <Link href="/cyber" className="block text-center text-xs font-mono text-emerald-300 underline">Voir l&apos;univers</Link>
        </section>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-emerald-500 text-[#05080F] text-sm font-bold rounded-full shadow-xl">{toast}</div>}
    </main>
  )
}
