'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const label = 'block text-xs font-bold text-slate-600 uppercase mb-1'

export default function AdminMinagePage() {
  const supabase = createClient()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const [enabled, setEnabled] = useState(true)
  const [paused, setPaused] = useState(false)
  const [reward, setReward] = useState('3')
  const [hours, setHours] = useState('24')
  const [premiumOnly, setPremiumOnly] = useState(false)
  const [showTimer, setShowTimer] = useState(true)
  const [title, setTitle] = useState('Minage')
  const [subtitle, setSubtitle] = useState('')
  const [stats, setStats] = useState({ mining: 0, ready: 0, coins_paid: 0, miners: 0 })

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2500) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_get_mining')
    if (error) { showMsg('Erreur : ' + error.message); return }
    const c = data.settings
    setEnabled(c.enabled); setPaused(c.paused)
    setReward(String(c.reward_coins)); setHours(String(c.duration_hours))
    setPremiumOnly(c.premium_only); setShowTimer(c.show_timer)
    setTitle(c.title); setSubtitle(c.subtitle || '')
    setStats(data.stats)
  }, [supabase])

  useEffect(() => {
    async function init() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      setIsAdmin(true)
      await load()
      setLoading(false)
    }
    init()
  }, [supabase, router, load])

  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_save_mining', {
      p_enabled: enabled, p_reward_coins: parseInt(reward || '0', 10), p_duration_hours: parseFloat(hours || '0'),
      p_premium_only: premiumOnly, p_show_timer: showTimer, p_title: title, p_subtitle: subtitle,
    })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages sauvegardés !')
    load()
  }

  async function togglePause() {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_set_mining_paused', { p_paused: !paused })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(!paused ? 'Minage mis en pause' : 'Minage relancé')
    load()
  }

  async function resetAll() {
    if (!confirm('Annuler toutes les sessions en cours ? Les mineurs perdront leur progression (aucun jeton ne sera versé).')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_reset_mining')
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(`${data.deleted} session(s) annulée(s)`)
    load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin"></div></div>
  if (!isAdmin) return null

  const Toggle = ({ value, onChange, text, hint }: { value: boolean; onChange: (v: boolean) => void; text: string; hint?: string }) => (
    <button type="button" onClick={() => onChange(!value)} className="w-full flex items-center justify-between gap-3 text-left">
      <span>
        <span className="block text-sm font-bold text-slate-900">{text}</span>
        {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
      </span>
      <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${value ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${value ? 'translate-x-5' : ''}`}></span>
      </span>
    </button>
  )

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Minage</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">

        {/* Statistiques */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { l: 'En train de miner', v: stats.mining },
            { l: 'À récupérer', v: stats.ready },
            { l: 'Mineurs au total', v: stats.miners },
            { l: 'Jetons distribués', v: Number(stats.coins_paid).toLocaleString('fr-FR') },
          ].map(s => (
            <div key={s.l} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <p className="text-2xl font-black text-slate-900">{s.v}</p>
              <p className="text-[10px] font-bold text-slate-500 uppercase mt-1">{s.l}</p>
            </div>
          ))}
        </div>

        {/* Pause */}
        <div className={`rounded-2xl p-5 border ${paused ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'} shadow-sm`}>
          <p className="font-black text-slate-900 mb-1">{paused ? '⏸️ Minage en pause' : '▶️ Minage actif'}</p>
          <p className="text-xs text-slate-600 mb-3 leading-relaxed">
            {paused
              ? 'Tous les compteurs sont figés et personne ne peut lancer ni récupérer. À la reprise, le temps de pause est ajouté à chaque session : personne n\'est pénalisé.'
              : 'En pause, tous les compteurs se figent jusqu\'à la reprise.'}
          </p>
          <button onClick={togglePause} disabled={busy} className={`w-full py-3 font-bold rounded-xl active:scale-95 transition disabled:opacity-50 ${paused ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-white'}`}>
            {paused ? 'Reprendre le minage' : 'Mettre en pause'}
          </button>
        </div>

        {/* Réglages */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
          <Toggle value={enabled} onChange={setEnabled} text="Fonctionnalité activée" hint="Désactivée : la carte disparaît du dashboard." />

          <div>
            <label className={label}>Jetons gagnés par session</label>
            <input type="number" min="0" value={reward} onChange={e => setReward(e.target.value)} className={input} />
            <p className="text-[11px] text-slate-500 mt-1">L'utilisateur ne voit jamais ce total, seulement le compteur qui monte.</p>
          </div>

          <div>
            <label className={label}>Durée d'une session (heures)</label>
            <input type="number" min="0.02" step="any" value={hours} onChange={e => setHours(e.target.value)} className={input} />
            <p className="text-[11px] text-slate-500 mt-1">24 = une fois par jour. Les changements s'appliquent aux nouvelles sessions.</p>
          </div>

          <Toggle value={premiumOnly} onChange={setPremiumOnly} text="Réservé aux comptes Premium" />
          <Toggle value={showTimer} onChange={setShowTimer} text="Afficher le temps restant" />

          <div>
            <label className={label}>Titre de la carte</label>
            <input type="text" maxLength={40} value={title} onChange={e => setTitle(e.target.value)} className={input} />
          </div>
          <div>
            <label className={label}>Sous-titre</label>
            <input type="text" maxLength={120} value={subtitle} onChange={e => setSubtitle(e.target.value)} className={input} />
          </div>

          <button onClick={save} disabled={busy} className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl shadow-md disabled:opacity-50 active:scale-95 transition">
            {busy ? 'Enregistrement...' : 'Sauvegarder les réglages'}
          </button>
        </div>

        {/* Zone sensible */}
        <div className="bg-white rounded-2xl p-5 border border-rose-200 shadow-sm">
          <p className="font-black text-rose-600 text-sm mb-1">Zone sensible</p>
          <p className="text-xs text-slate-500 mb-3">Annule toutes les sessions en cours, sans verser de jetons.</p>
          <button onClick={resetAll} disabled={busy} className="w-full py-3 bg-rose-50 text-rose-600 font-bold rounded-xl border border-rose-200 active:scale-95 transition disabled:opacity-50">
            Annuler toutes les sessions
          </button>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl">{toast}</div>
      )}
    </main>
  )
}
