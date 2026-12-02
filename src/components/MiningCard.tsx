'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'

type Status = {
  enabled: boolean
  paused: boolean
  status: 'idle' | 'mining' | 'ready'
  title: string
  subtitle: string
  showTimer: boolean
  premiumLocked: boolean
  elapsed: number      // secondes écoulées au moment du chargement
  duration: number     // durée totale (secondes)
  rate: number         // jetons par seconde (jamais affiché tel quel)
}

function pad(n: number) { return n.toString().padStart(2, '0') }
function formatRemaining(sec: number) {
  const t = Math.max(0, Math.ceil(sec))
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`
}

export default function MiningCard() {
  const supabase = createClient()
  const [st, setSt] = useState<Status | null>(null)
  const [fetchedAt, setFetchedAt] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const apply = useCallback((d: any) => {
    if (!d || d.success === false) return
    if (d.enabled === false) { setSt(null); return }
    setSt({
      enabled: true,
      paused: !!d.paused,
      status: d.status,
      title: d.title || 'Minage',
      subtitle: d.subtitle || '',
      showTimer: d.show_timer !== false,
      premiumLocked: !!d.premium_locked,
      elapsed: Number(d.elapsed_seconds || 0),
      duration: Number(d.duration_seconds || 1),
      rate: Number(d.rate_per_second || 0),
    })
    setFetchedAt(Date.now())
    setNow(Date.now())
  }, [])

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_mining_status')
    if (!error) apply(data)
  }, [supabase, apply])

  useEffect(() => { refresh() }, [refresh])

  // Resynchronise avec le serveur (pause/reprise de l'admin) toutes les 60 s et au retour sur l'app
  useEffect(() => {
    const id = setInterval(refresh, 60000)
    const onVis = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis) }
  }, [refresh])

  // Tic-tac chaque seconde, sauf en pause ou si rien ne tourne
  const running = !!st && st.status === 'mining' && !st.paused
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  if (!st) return null

  const live = st.status === 'mining' && !st.paused ? (now - fetchedAt) / 1000 : 0
  const elapsed = Math.min(st.elapsed + live, st.duration)
  const finished = st.status === 'ready' || (st.status === 'mining' && elapsed >= st.duration)
  const status = finished ? 'ready' : st.status
  const mined = (status === 'idle' ? 0 : elapsed * st.rate).toFixed(5)

  async function start() {
    if (busy) return
    setBusy(true); setMessage(null)
    try {
      const { data, error } = await supabase.rpc('start_mining')
      if (error) throw error
      if (!data?.success) { setMessage({ type: 'err', text: data?.error || 'Impossible de lancer le minage.' }); await refresh(); return }
      apply(data)
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Erreur réseau, réessaie.' })
    } finally { setBusy(false) }
  }

  async function claim() {
    if (busy) return
    setBusy(true); setMessage(null)
    try {
      const { data, error } = await supabase.rpc('claim_mining')
      if (error) throw error
      if (!data?.success) { setMessage({ type: 'err', text: data?.error || 'Impossible de récupérer les jetons.' }); await refresh(); return }
      setMessage({ type: 'ok', text: `+${data.reward} jetons ajoutés à ton solde !` })
      await refresh()
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Erreur réseau, réessaie.' })
    } finally { setBusy(false) }
  }

  const badge =
    st.paused ? { t: 'EN PAUSE', c: 'bg-white/10 text-slate-300 border-white/10' }
    : status === 'mining' ? { t: 'EN COURS', c: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' }
    : status === 'ready' ? { t: 'TERMINÉ', c: 'bg-amber-400/20 text-amber-300 border-amber-400/30' }
    : { t: 'INACTIF', c: 'bg-white/10 text-slate-300 border-white/10' }

  return (
    <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-800 rounded-2xl p-5 text-white shadow-lg relative overflow-hidden">
      <div className="absolute top-0 right-0 w-32 h-32 bg-amber-400/20 rounded-full blur-2xl transform translate-x-10 -translate-y-10"></div>
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-indigo-500/20 rounded-full blur-2xl transform -translate-x-8 translate-y-8"></div>

      <div className="relative z-10">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 bg-amber-400/20 rounded-xl flex items-center justify-center text-amber-300 ${running ? 'animate-pulse' : ''}`}>
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
            </div>
            <div>
              <h3 className="font-black text-base leading-tight">{st.title}</h3>
              {st.subtitle && <p className="text-[11px] text-slate-400">{st.subtitle}</p>}
            </div>
          </div>
          <span className={`text-[10px] font-bold px-2 py-1 rounded-full border whitespace-nowrap ${badge.c}`}>{badge.t}</span>
        </div>

        <div className="flex items-baseline justify-between mb-4">
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-black tabular-nums">{mined}</span>
            <span className="text-sm font-bold text-slate-400">jetons</span>
          </div>
          {status === 'mining' && st.showTimer && (
            <span className="text-sm font-mono font-bold text-amber-300 tabular-nums">{formatRemaining(st.duration - elapsed)}</span>
          )}
        </div>

        {st.paused && (
          <p className="mb-3 text-xs text-slate-300 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-center">Le minage est temporairement en pause. Ton compteur reprendra automatiquement.</p>
        )}

        {st.premiumLocked && status === 'idle' ? (
          <p className="text-xs text-amber-300 bg-amber-400/10 border border-amber-400/20 rounded-lg px-3 py-3 text-center font-bold">Minage réservé aux comptes Premium</p>
        ) : status === 'idle' ? (
          <button onClick={start} disabled={busy || st.paused} className="w-full py-3 bg-amber-400 text-slate-950 font-black text-sm rounded-xl active:scale-95 transition disabled:opacity-50">
            {busy ? 'Lancement…' : 'Lancer le minage'}
          </button>
        ) : status === 'mining' ? (
          <button disabled className="w-full py-3 bg-white/10 text-slate-400 font-bold text-sm rounded-xl border border-white/10 cursor-not-allowed">Minage en cours…</button>
        ) : (
          <button onClick={claim} disabled={busy || st.paused} className="w-full py-3 bg-emerald-500 text-slate-950 font-black text-sm rounded-xl active:scale-95 transition disabled:opacity-50">
            {busy ? 'Récupération…' : 'Récupérer mes jetons'}
          </button>
        )}

        {message && (
          <p className={`mt-3 text-xs font-medium text-center ${message.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{message.text}</p>
        )}
      </div>
    </div>
  )
}
