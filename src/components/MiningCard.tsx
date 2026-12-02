'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'

export type MiningStatus = {
  enabled: boolean
  paused: boolean
  status: 'idle' | 'mining' | 'ready'
  title: string
  subtitle: string
  showTimer: boolean
  premiumLocked: boolean
  elapsed: number        // secondes écoulées au moment du chargement
  duration: number       // durée totale (secondes)
  mined: number          // jetons minés au moment du chargement
  rate: number           // jetons par seconde (boost des machines inclus) — jamais affiché tel quel
  boost: number          // multiplicateur actuel
  nextChange: number     // secondes avant le prochain changement de vitesse (fin d'une machine…)
  machines: { id: string; name: string; art: string; multiplier: number; ends_in_seconds: number }[]
}

function pad(n: number) { return n.toString().padStart(2, '0') }
function formatRemaining(sec: number) {
  const t = Math.max(0, Math.ceil(sec))
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`
}

export function parseStatus(d: any): MiningStatus | null {
  if (!d || d.success === false || d.enabled === false) return null
  return {
    enabled: true,
    paused: !!d.paused,
    status: d.status,
    title: d.title || 'Minage',
    subtitle: d.subtitle || '',
    showTimer: d.show_timer !== false,
    premiumLocked: !!d.premium_locked,
    elapsed: Number(d.elapsed_seconds || 0),
    duration: Number(d.duration_seconds || 1),
    mined: Number(d.mined || 0),
    rate: Number(d.rate_per_second || 0),
    boost: Number(d.boost || 1),
    nextChange: Number(d.next_change_seconds ?? 1e9),
    machines: Array.isArray(d.machines) ? d.machines : [],
  }
}

/** Charge l'état du minage et le tient à jour (resynchronisation serveur + tic-tac local). */
export function useMining() {
  const [supabase] = useState(() => createClient())
  const [st, setSt] = useState<MiningStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [fetchedAt, setFetchedAt] = useState(Date.now())
  const [now, setNow] = useState(Date.now())

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_mining_status')
    if (!error) {
      setSt(parseStatus(data))
      setFetchedAt(Date.now())
      setNow(Date.now())
    }
    setLoaded(true)
  }, [supabase])

  useEffect(() => { refresh() }, [refresh])

  // Les autres écrans (location d'une machine…) peuvent demander une mise à jour immédiate
  useEffect(() => {
    const h = () => { void refresh() }
    window.addEventListener('xafearn:mining-refresh', h)
    return () => window.removeEventListener('xafearn:mining-refresh', h)
  }, [refresh])

  // Resynchronise toutes les 60 s et au retour sur l'app (pause/reprise de l'admin, fin d'une machine…)
  useEffect(() => {
    const id = setInterval(refresh, 60000)
    const onVis = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis) }
  }, [refresh])

  const running = !!st && st.status === 'mining' && !st.paused

  // Tic-tac chaque seconde
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  // Resynchronise exactement quand la vitesse doit changer (fin d'une machine) ou quand le minage se termine
  useEffect(() => {
    if (!running || !st) return
    const wait = Math.min(st.nextChange, st.duration - st.elapsed)
    if (!isFinite(wait) || wait > 86400) return
    const id = setTimeout(refresh, Math.max(1000, wait * 1000 + 800))
    return () => clearTimeout(id)
  }, [running, st, refresh])

  const live = running ? (now - fetchedAt) / 1000 : 0
  const elapsed = st ? Math.min(st.elapsed + live, st.duration) : 0
  const finished = !!st && (st.status === 'ready' || (st.status === 'mining' && elapsed >= st.duration))
  const status: MiningStatus['status'] = st ? (finished ? 'ready' : st.status) : 'idle'
  const mined = st ? (status === 'idle' ? 0 : st.mined + (running && !finished ? st.rate * live : 0)) : 0

  return { st, loaded, refresh, status, elapsed, mined, running, supabase }
}

export default function MiningCard() {
  const { st, loaded, refresh, status, elapsed, mined, running, supabase } = useMining()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  if (!loaded) {
    return (
      <div className="bg-slate-900 rounded-2xl p-5 flex items-center justify-center h-40">
        <div className="w-6 h-6 border-4 border-white/20 border-t-amber-300 rounded-full animate-spin"></div>
      </div>
    )
  }
  if (!st) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 text-center text-sm text-slate-500">
        Le minage est indisponible pour le moment.
      </div>
    )
  }

  async function start() {
    if (busy) return
    setBusy(true); setMessage(null)
    try {
      const { data, error } = await supabase.rpc('start_mining')
      if (error) throw error
      if (!data?.success) setMessage({ type: 'err', text: data?.error || 'Impossible de lancer le minage.' })
      await refresh()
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
      if (!data?.success) setMessage({ type: 'err', text: data?.error || 'Impossible de récupérer les jetons.' })
      else setMessage({ type: 'ok', text: `+${data.reward} jetons ajoutés à ton solde !` })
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

        <div className="flex items-baseline justify-between mb-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-black tabular-nums">{mined.toFixed(5)}</span>
            <span className="text-sm font-bold text-slate-400">jetons</span>
          </div>
          {status === 'mining' && st.showTimer && (
            <span className="text-sm font-mono font-bold text-amber-300 tabular-nums">{formatRemaining(st.duration - elapsed)}</span>
          )}
        </div>

        {st.boost > 1 && status !== 'idle' && (
          <div className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-black text-amber-300 bg-amber-400/10 border border-amber-400/20 rounded-full px-2.5 py-1">
            ⚡ Boost ×{Number(st.boost.toFixed(2))} actif
          </div>
        )}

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
