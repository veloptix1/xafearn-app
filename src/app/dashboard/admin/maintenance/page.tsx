'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const FEATURES = [
  { key: 'maint_retraits', label: 'Retraits' },
  { key: 'maint_recuperations', label: 'Récupération des gains (paliers)' },
  { key: 'maint_activations', label: 'Activations Premium et paiements' },
  { key: 'maint_cadeaux', label: 'Cadeaux en jetons' },
]

export default function AdminMaintenancePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [mode, setMode] = useState<'full' | 'partial'>('full')
  const [message, setMessage] = useState('')
  const [reopen, setReopen] = useState('')
  const [features, setFeatures] = useState<string[]>([])
  const [signupOpen, setSignupOpen] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      const { data: dev } = await supabase.rpc('is_developer')
      if (!(prof?.role === 'admin' || prof?.is_admin || dev)) return router.replace('/dashboard')
      const { data: m } = await supabase.rpc('get_maintenance')
      if (m) {
        setEnabled(!!m.enabled)
        setMode(m.mode === 'partial' ? 'partial' : 'full')
        setMessage(m.message || '')
        setReopen(m.reopen_at ? String(m.reopen_at).slice(0, 16) : '')
        setFeatures(Array.isArray(m.features) ? m.features : [])
        setSignupOpen(!!m.signup_open)
      }
      setLoading(false)
    })()
  }, [supabase, router])

  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_maintenance_save', {
      p: {
        maintenance: { enabled, mode, message: message.trim(), reopen_at: reopen ? new Date(reopen).toISOString() : null, features },
        signup_open: signupOpen,
      },
    })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages enregistrés')
  }

  const toggleFeature = (k: string) => setFeatures((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const Toggle = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
    <button type="button" onClick={onClick} className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white shadow transition ${on ? 'translate-x-5' : ''}`} />
    </button>
  )

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Maintenance</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-black text-sm">Mode maintenance</p>
            <p className="text-[11px] text-slate-500">{enabled ? 'Activé : les membres sont bloqués' : 'Désactivé : l’app fonctionne normalement'}</p>
          </div>
          <Toggle on={enabled} onClick={() => setEnabled(!enabled)} />
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="font-black text-sm">Portée</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode('full')} className={`py-2.5 rounded-xl text-sm font-bold ${mode === 'full' ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>Tout fermer</button>
            <button type="button" onClick={() => setMode('partial')} className={`py-2.5 rounded-xl text-sm font-bold ${mode === 'partial' ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>Certaines fonctions</button>
          </div>
          {mode === 'partial' && (
            <div className="space-y-2 pt-1">
              {FEATURES.map((f) => (
                <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                  <span>{f.label}</span>
                  <Toggle on={features.includes(f.key)} onClick={() => toggleFeature(f.key)} />
                </label>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-black text-sm">Message affiché aux membres</p>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
          <p className="text-[11px] text-slate-500">Date de réouverture (facultative)</p>
          <input type="datetime-local" value={reopen} onChange={(e) => setReopen(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none" />
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-black text-sm">Inscriptions ouvertes</p>
            <p className="text-[11px] text-slate-500">Fermer bloque la création de nouveaux comptes (anti-bots).</p>
          </div>
          <Toggle on={signupOpen} onClick={() => setSignupOpen(!signupOpen)} />
        </section>

        <button onClick={save} disabled={busy} className="w-full py-3.5 bg-slate-900 text-white font-black rounded-xl disabled:opacity-50">Enregistrer</button>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl">{toast}</div>}
    </main>
  )
}
