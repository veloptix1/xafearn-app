'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink, shareMessage } from '@/lib/share'
import ReferralPlan from '@/components/ReferralPlan'

type Fil = { name: string; premium: boolean; joined: string }
type Summary = { pending_fcfa: number; pending_count: number; premium_count: number; withdrawable_fcfa: number; per_referral: number; filleuls: Fil[] }
type Tier = { num: number; name: string; threshold: number; reward: number; tagline: string; reached: boolean; paid: boolean; claimable: boolean }

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')
const TIER_BG: Record<number, string> = {
  1: 'from-amber-700 to-orange-500', 2: 'from-slate-400 to-slate-200', 3: 'from-yellow-400 to-amber-300',
  4: 'from-teal-400 to-cyan-300', 5: 'from-sky-500 to-indigo-400', 6: 'from-emerald-500 to-green-300',
  7: 'from-rose-500 to-pink-400', 8: 'from-violet-600 to-fuchsia-400',
}

export default function MonLienPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState('')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [tiers, setTiers] = useState<Tier[]>([])
  const [count, setCount] = useState(0)
  const [busy, setBusy] = useState<number | null>(null)
  const [wd, setWd] = useState<any>(null)
  const [wdAmount, setWdAmount] = useState('')
  const [wdBusy, setWdBusy] = useState(false)
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)
  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const [{ data: s }, { data: g }] = await Promise.all([supabase.rpc('referral_summary'), supabase.rpc('gold_status')])
    if (s?.success) setSummary(s as Summary)
    if (g?.success) { setTiers(g.tiers || []); setCount(g.count || 0) }
    const { data: w } = await supabase.rpc('my_withdrawal_info')
    if (w?.success) setWd(w)
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('referral_code').eq('id', session.user.id).single()
      setCode(prof?.referral_code || '')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  const link = code ? `${SITE_URL}/signup?ref=${code}` : ''

  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link); flash('Lien copié') } catch { flash('Copie impossible : sélectionne le lien', false) }
  }
  const share = async () => {
    if (!link) return
    const r = await shareLink(shareMessage.parrainage(), link)
    if (r === 'failed') flash('Partage impossible sur ce téléphone', false)
  }

  const claim = async (t: Tier) => {
    if (busy) return
    setBusy(t.num)
    const { data, error } = await supabase.rpc('gold_claim', { p_tier: t.num })
    setBusy(null)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Récupération impossible', false)
    flash(`${fmt(data.amount)} F ajoutés à ton solde`)
    await load()
  }

  const requestWithdraw = async () => {
    const amt = Math.floor(Number(wdAmount.replace(/\s/g, '')) || 0)
    if (!amt) return flash('Indique un montant', false)
    setWdBusy(true)
    const { data, error } = await supabase.rpc('request_withdrawal', { p_amount: amt })
    setWdBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Demande impossible', false)
    setWdAmount('')
    flash('Demande envoyée')
    await load()
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-950"><div className="w-9 h-9 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" /></div>

  const nextTier = tiers.find((t) => !t.reached)
  const prevReached = [...tiers].reverse().find((t) => t.reached)
  const base = prevReached ? prevReached.threshold : 0
  const progress = nextTier ? Math.min(100, Math.round(((count - base) / Math.max(1, nextTier.threshold - base)) * 100)) : 100

  return (
    <main className="min-h-dvh bg-slate-950 text-white pb-32 overflow-x-hidden">
      <style>{`@keyframes mlshine { 0% { transform: translateX(-120%) skewX(-20deg); } 100% { transform: translateX(260%) skewX(-20deg); } }
        @keyframes mlfloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        @media (prefers-reduced-motion: reduce) { .mlmotion * { animation: none !important; } }`}</style>

      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur px-4 py-3 flex items-center gap-3 border-b border-white/5" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black">Mon lien</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto mlmotion">
        {/* Lien */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-500 via-indigo-600 to-indigo-900 p-5 space-y-4 shadow-2xl shadow-indigo-900/40">
          <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-1/3 bg-white/15 blur-md" style={{ animation: 'mlshine 4s ease-in-out infinite' }} />
          <div className="relative">
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Ton lien de parrainage</p>
            <p className="text-sm text-white/85 mt-1">Chaque personne qui s&apos;inscrit avec ton lien et active son Premium te rapporte.</p>
          </div>
          <div className="relative rounded-2xl bg-black/20 px-4 py-3 min-w-0">
            <p className="text-[11px] font-mono break-all text-white/90">{link || 'Lien indisponible'}</p>
          </div>
          <div className="relative grid grid-cols-2 gap-2">
            <button onClick={copy} disabled={!link} className="py-3 rounded-2xl bg-white text-indigo-700 font-black text-sm active:scale-95 transition disabled:opacity-50">Copier</button>
            <button onClick={share} disabled={!link} className="py-3 rounded-2xl bg-white/20 font-black text-sm active:scale-95 transition disabled:opacity-50">Partager</button>
          </div>
          <p className="relative text-[11px] text-white/70">Code : <span className="font-mono font-black text-white">{code || '—'}</span></p>
        </section>

        {/* Argent en attente / retirable */}
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-4 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">En attente</p>
            <p className="text-2xl font-black mt-1 truncate">{fmt(summary?.pending_fcfa ?? 0)} <span className="text-xs text-white/60">F</span></p>
            <p className="text-[10px] text-white/60 mt-1 leading-snug">{summary?.pending_count ?? 0} filleul(s) qui n&apos;ont pas encore activé</p>
          </div>
          <div className="rounded-2xl bg-emerald-400/10 border border-emerald-400/30 p-4 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Retirable</p>
            <p className="text-2xl font-black mt-1 truncate">{fmt(wd?.retirable ?? 0)} <span className="text-xs text-white/60">F</span></p>
            <p className="text-[10px] text-white/60 mt-1 leading-snug">Gains de filleuls activés</p>
          </div>
        </section>

        <p className="text-[11px] text-white/50 leading-relaxed px-1">
          L&apos;argent « en attente » ne peut pas être retiré. Il devient retirable quand ton filleul active son Premium.
          Montant par filleul : {fmt(summary?.per_referral ?? 800)} F.
        </p>

        {/* Retrait */}
        <section className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
          <div>
            <h2 className="font-black">Retirer mes gains</h2>
            <p className="text-[11px] text-white/50">Seuls tes gains de filleuls et paliers récupérés sont retirables.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-400/10 p-3 min-w-0">
              <p className="text-[10px] font-black text-emerald-300 uppercase">Disponible</p>
              <p className="text-xl font-black truncate">{fmt(wd?.retirable ?? 0)} <span className="text-[10px] text-white/60">F</span></p>
            </div>
            <div className="rounded-2xl bg-white/5 p-3 min-w-0">
              <p className="text-[10px] font-black text-white/60 uppercase">Minimum</p>
              <p className="text-xl font-black truncate">{fmt(wd?.minimum ?? 2000)} <span className="text-[10px] text-white/60">F</span></p>
            </div>
          </div>

          {wd?.pending ? (
            <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-3">
              <p className="text-xs font-black text-amber-300">Demande en cours</p>
              <p className="text-sm font-bold">{fmt(wd.pending.amount)} F · bloqué jusqu&apos;au traitement</p>
            </div>
          ) : (
            <>
              {!wd?.has_phone && <p className="text-xs text-rose-300">Ajoute ton numéro de téléphone pour retirer.</p>}
              {wd && !wd.account_ok && <p className="text-xs text-amber-300">Ton compte doit être ouvert depuis au moins 72 h pour retirer.</p>}
              <div className="flex gap-2">
                <input inputMode="numeric" value={wdAmount} onChange={(e) => setWdAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Montant en FCFA" className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-xl px-3 py-3 text-sm outline-none focus:border-sky-400" />
                <button onClick={requestWithdraw} disabled={wdBusy || !wd?.has_phone || !wd?.account_ok} className="shrink-0 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 font-black text-sm disabled:opacity-40 active:scale-95 transition">{wdBusy ? '…' : 'Retirer'}</button>
              </div>
            </>
          )}

          {(wd?.history || []).length > 0 && (
            <ul className="space-y-2">
              {wd.history.map((h: any, i: number) => (
                <li key={i} className="flex items-center justify-between text-xs rounded-xl bg-white/5 px-3 py-2">
                  <span className="font-bold">{fmt(h.amount)} F</span>
                  <span className={`font-black ${h.status === 'paid' ? 'text-emerald-300' : h.status === 'rejected' ? 'text-rose-300' : 'text-amber-300'}`}>{h.status === 'paid' ? 'Envoyé' : h.status === 'rejected' ? 'Refusé' : 'En cours'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Paliers Gold */}
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-black">Paliers Gold</h2>
              <p className="text-[11px] text-white/50">{count} filleul(s) direct(s) Premium</p>
            </div>
            {nextTier && <p className="text-[11px] text-white/60">Prochain : {nextTier.name}</p>}
          </div>
          {nextTier && (
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all duration-700" style={{ width: `${progress}%` }} />
            </div>
          )}
          <div className="space-y-3">
            {tiers.map((t) => (
              <article key={t.num} className={`relative overflow-hidden rounded-2xl p-4 bg-gradient-to-br ${TIER_BG[t.num] || TIER_BG[1]} ${t.reached ? '' : 'opacity-50 grayscale-[40%]'}`}>
                {t.reached && <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-1/3 bg-white/25 blur-md" style={{ animation: 'mlshine 3.4s ease-in-out infinite' }} />}
                <div className="relative flex items-center gap-3 min-w-0">
                  <div className="shrink-0 w-12 h-12 rounded-full bg-white/25 ring-2 ring-white/50 flex items-center justify-center" style={{ animation: t.reached ? 'mlfloat 3s ease-in-out infinite' : undefined }}>
                    <span className="text-lg font-black">{t.name.charAt(0)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Palier {t.num}</p>
                    <p className="font-black truncate">{t.name} · {fmt(t.reward)} F</p>
                    <p className="text-[11px] text-white/80 truncate">{t.reached ? t.tagline : `Encore ${fmt(t.threshold - count)} filleul(s) direct(s)`}</p>
                  </div>
                </div>
                <div className="relative mt-3">
                  {t.paid ? (
                    <span className="inline-block text-[11px] font-black bg-black/25 px-3 py-1.5 rounded-full">Récupéré</span>
                  ) : t.claimable ? (
                    <button onClick={() => claim(t)} disabled={busy !== null} className="w-full py-2.5 rounded-xl bg-white text-slate-900 font-black text-sm active:scale-95 transition disabled:opacity-60">
                      {busy === t.num ? 'Récupération…' : `Récupérer mes ${fmt(t.reward)} F`}
                    </button>
                  ) : (
                    <span className="inline-block text-[11px] font-black bg-black/20 px-3 py-1.5 rounded-full">Non atteint</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Filleuls */}
        <section className="space-y-3">
          <h2 className="font-black">Mes filleuls directs</h2>
          {(summary?.filleuls || []).length === 0 && <p className="text-sm text-white/50 py-4">Partage ton lien pour voir tes filleuls ici.</p>}
          <ul className="space-y-2">
            {(summary?.filleuls || []).map((f, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-3 min-w-0">
                <span className="shrink-0 w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center font-black">{(f.name || '?').charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold truncate">{f.name}</p>
                  <p className="text-[10px] text-white/50">Inscrit le {new Date(f.joined).toLocaleDateString('fr-FR')}</p>
                </div>
                {f.premium
                  ? <span className="shrink-0 text-[10px] font-black bg-emerald-400/20 text-emerald-300 px-2.5 py-1 rounded-full">Premium</span>
                  : <span className="shrink-0 text-[10px] font-black bg-amber-400/20 text-amber-300 px-2.5 py-1 rounded-full">En attente</span>}
              </li>
            ))}
          </ul>
        </section>

        {/* Plan de parrainage */}
        <ReferralPlan price={2200} />
      </div>

      {toast && <div className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 rounded-full shadow-xl text-sm font-black max-w-[90%] text-center ${toast.ok ? 'bg-emerald-400 text-slate-900' : 'bg-rose-500 text-white'}`}>{toast.t}</div>}
    </main>
  )
}
