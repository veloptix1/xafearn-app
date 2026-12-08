'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink, shareMessage } from '@/lib/share'
import ReferralPlan from '@/components/ReferralPlan'

// Thème clair fixe : la page ne change pas avec le mode sombre du téléphone
const LIGHT = { backgroundColor: '#f8fafc', color: '#0f172a' } as const
const CARD = { backgroundColor: '#ffffff', color: '#0f172a', border: '1px solid #e2e8f0' } as const
const MUTED = { color: '#64748b' } as const

type Fil = { name: string; premium: boolean; joined: string }
type Summary = { pending_fcfa: number; pending_count: number; premium_count: number; per_referral: number; filleuls: Fil[] }
type Tier = { num: number; name: string; threshold: number; reward: number; tagline: string; reached: boolean; paid: boolean; claimable: boolean }
type Plan = { l1: number; l2: number; l3: number }

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')
const TIER_BG: Record<number, string> = {
  1: 'linear-gradient(135deg,#b45309,#f97316)', 2: 'linear-gradient(135deg,#94a3b8,#cbd5e1)', 3: 'linear-gradient(135deg,#eab308,#fbbf24)',
  4: 'linear-gradient(135deg,#14b8a6,#67e8f9)', 5: 'linear-gradient(135deg,#0ea5e9,#818cf8)', 6: 'linear-gradient(135deg,#10b981,#86efac)',
  7: 'linear-gradient(135deg,#f43f5e,#f472b6)', 8: 'linear-gradient(135deg,#7c3aed,#e879f9)',
}

export default function MonLienPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState('')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [tiers, setTiers] = useState<Tier[]>([])
  const [count, setCount] = useState(0)
  const [wd, setWd] = useState<any>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [wdAmount, setWdAmount] = useState('')
  const [wdBusy, setWdBusy] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)
  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const [{ data: s }, { data: g }, { data: w }, { data: p }] = await Promise.all([
      supabase.rpc('referral_summary'), supabase.rpc('gold_status'), supabase.rpc('my_withdrawal_info'), supabase.rpc('get_referral_plan'),
    ])
    if (s?.success) setSummary(s)
    if (g?.success) { setTiers(g.tiers || []); setCount(g.count || 0) }
    if (w?.success) setWd(w)
    if (p) setPlan({ l1: Number(p.l1), l2: Number(p.l2), l3: Number(p.l3) })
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
    if (busy !== null) return
    setBusy(t.num)
    const { data, error } = await supabase.rpc('gold_claim', { p_tier: t.num })
    setBusy(null)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Récupération impossible', false)
    flash(`${fmt(data.amount)} F ajoutés à ton solde`)
    await load()
  }
  const requestWithdraw = async () => {
    const amt = Math.floor(Number(wdAmount) || 0)
    if (!amt) return flash('Indique un montant', false)
    setWdBusy(true)
    const { data, error } = await supabase.rpc('request_withdrawal', { p_amount: amt })
    setWdBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Demande impossible', false)
    setWdAmount('')
    flash('Demande envoyée')
    await load()
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center" style={LIGHT}><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const nextTier = tiers.find((t) => !t.reached)
  const prevReached = [...tiers].reverse().find((t) => t.reached)
  const base = prevReached ? prevReached.threshold : 0
  const progress = nextTier ? Math.min(100, Math.round(((count - base) / Math.max(1, nextTier.threshold - base)) * 100)) : 100

  return (
    <main className="min-h-dvh pb-32 overflow-x-hidden" style={LIGHT}>
      <header className="sticky top-0 z-20 px-4 py-3 flex items-center gap-3" style={{ ...CARD, borderTop: 'none', borderLeft: 'none', borderRight: 'none', borderRadius: 0, paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: '#f1f5f9', color: '#334155' }}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black" style={{ color: '#0f172a' }}>Mon lien</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        {/* Lien */}
        <section className="rounded-3xl p-5 space-y-4 shadow-lg" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)', color: '#ffffff' }}>
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: '#bae6fd' }}>Ton lien de parrainage</p>
            <p className="text-sm mt-1" style={{ color: '#e0f2fe' }}>Chaque personne qui s&apos;inscrit avec ton lien et active son Premium te rapporte.</p>
          </div>
          <div className="rounded-2xl px-4 py-3 min-w-0" style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
            <p className="text-[11px] font-mono break-all" style={{ color: '#ffffff' }}>{link || 'Lien indisponible'}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={copy} disabled={!link} className="py-3 rounded-2xl font-black text-sm active:scale-95 transition disabled:opacity-50" style={{ backgroundColor: '#ffffff', color: '#312e81' }}>Copier</button>
            <button onClick={share} disabled={!link} className="py-3 rounded-2xl font-black text-sm active:scale-95 transition disabled:opacity-50" style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff' }}>Partager</button>
          </div>
          <p className="text-[11px]" style={{ color: '#e0f2fe' }}>Code : <span className="font-mono font-black" style={{ color: '#ffffff' }}>{code || '—'}</span></p>
        </section>

        {/* En attente / retirable */}
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl p-4 min-w-0" style={{ ...CARD, backgroundColor: '#fffbeb', borderColor: '#fde68a' }}>
            <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: '#b45309' }}>En attente</p>
            <p className="text-2xl font-black mt-1 truncate">{fmt(summary?.pending_fcfa ?? 0)} <span className="text-xs" style={MUTED}>F</span></p>
            <p className="text-[10px] mt-1 leading-snug" style={MUTED}>{summary?.pending_count ?? 0} filleul(s) qui n&apos;ont pas encore activé</p>
          </div>
          <div className="rounded-2xl p-4 min-w-0" style={{ ...CARD, backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }}>
            <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: '#047857' }}>Retirable</p>
            <p className="text-2xl font-black mt-1 truncate">{fmt(wd?.retirable ?? 0)} <span className="text-xs" style={MUTED}>F</span></p>
            <p className="text-[10px] mt-1 leading-snug" style={MUTED}>Gains de filleuls activés</p>
          </div>
        </section>
        <p className="text-[11px] leading-relaxed px-1" style={MUTED}>L&apos;argent « en attente » ne peut pas être retiré. Il devient retirable quand ton filleul active son Premium.</p>

        {/* Retrait */}
        <section className="rounded-3xl p-5 space-y-4" style={CARD}>
          <div>
            <h2 className="font-black" style={{ color: '#0f172a' }}>Retirer mes gains</h2>
            <p className="text-[11px]" style={MUTED}>Minimum {fmt(wd?.minimum ?? 2000)} F. Le montant est bloqué dès la demande.</p>
          </div>
          {wd?.pending ? (
            <div className="rounded-2xl p-3" style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a' }}>
              <p className="text-xs font-black" style={{ color: '#b45309' }}>Demande en cours</p>
              <p className="text-sm font-bold">{fmt(wd.pending.amount)} F · bloqué jusqu&apos;au traitement</p>
            </div>
          ) : (
            <>
              {!wd?.has_phone && <p className="text-xs" style={{ color: '#be123c' }}>Ajoute ton numéro de téléphone pour retirer.</p>}
              {wd && !wd.account_ok && <p className="text-xs" style={{ color: '#b45309' }}>Ton compte doit être ouvert depuis au moins 72 h pour retirer.</p>}
              <div className="flex gap-2">
                <input inputMode="numeric" value={wdAmount} onChange={(e) => setWdAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Montant en FCFA" className="flex-1 min-w-0 rounded-xl px-3 py-3 text-sm outline-none" style={{ border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a' }} />
                <button onClick={requestWithdraw} disabled={wdBusy || !wd?.has_phone || !wd?.account_ok} className="shrink-0 px-4 rounded-xl font-black text-sm disabled:opacity-40 active:scale-95 transition" style={{ backgroundColor: '#0ea5e9', color: '#ffffff' }}>{wdBusy ? '…' : 'Retirer'}</button>
              </div>
            </>
          )}
          {(wd?.history || []).length > 0 && (
            <ul className="space-y-2">
              {wd.history.map((h: any, i: number) => (
                <li key={i} className="flex items-center justify-between text-xs rounded-xl px-3 py-2" style={{ backgroundColor: '#f8fafc' }}>
                  <span className="font-bold">{fmt(h.amount)} F</span>
                  <span className="font-black" style={{ color: h.status === 'paid' ? '#047857' : h.status === 'rejected' ? '#be123c' : '#b45309' }}>{h.status === 'paid' ? 'Envoyé' : h.status === 'rejected' ? 'Refusé' : 'En cours'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Gains par niveau : montants fixes */}
        {plan && (
          <section className="grid grid-cols-3 gap-2 text-center">
            {[{ n: 1, a: plan.l1, t: 'Directs' }, { n: 2, a: plan.l2, t: 'Niveau 2' }, { n: 3, a: plan.l3, t: 'Niveau 3' }].map((l) => (
              <div key={l.n} className="rounded-2xl p-3" style={CARD}>
                <p className="text-[10px] font-black uppercase" style={MUTED}>{l.t}</p>
                <p className="text-base font-black mt-1" style={{ color: '#0284c7' }}>+{fmt(l.a)} F</p>
                <p className="text-[10px]" style={MUTED}>par activation</p>
              </div>
            ))}
          </section>
        )}

        {/* Paliers Gold */}
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-black" style={{ color: '#0f172a' }}>Paliers Gold</h2>
              <p className="text-[11px]" style={MUTED}>{count} filleul(s) direct(s) Premium</p>
            </div>
            {nextTier && <p className="text-[11px]" style={MUTED}>Prochain : {nextTier.name}</p>}
          </div>
          {nextTier && (
            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: '#e2e8f0' }}>
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${progress}%`, background: 'linear-gradient(90deg,#0ea5e9,#f59e0b)' }} />
            </div>
          )}
          {tiers.map((t) => (
            <article key={t.num} className="rounded-2xl p-4" style={{ background: TIER_BG[t.num] || TIER_BG[1], color: '#ffffff', opacity: t.reached ? 1 : 0.55 }}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="shrink-0 w-12 h-12 rounded-full flex items-center justify-center font-black text-lg" style={{ backgroundColor: 'rgba(255,255,255,0.25)' }}>{t.name.charAt(0)}</div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.85)' }}>Palier {t.num}</p>
                  <p className="font-black truncate">{t.name} · {fmt(t.reward)} F</p>
                  <p className="text-[11px] truncate" style={{ color: 'rgba(255,255,255,0.85)' }}>{t.reached ? t.tagline : `Encore ${fmt(t.threshold - count)} filleul(s) direct(s)`}</p>
                </div>
              </div>
              <div className="mt-3">
                {t.paid ? (
                  <span className="inline-block text-[11px] font-black px-3 py-1.5 rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>Récupéré</span>
                ) : t.claimable ? (
                  <button onClick={() => claim(t)} disabled={busy !== null} className="w-full py-2.5 rounded-xl font-black text-sm active:scale-95 transition disabled:opacity-60" style={{ backgroundColor: '#ffffff', color: '#0f172a' }}>
                    {busy === t.num ? 'Récupération…' : `Récupérer mes ${fmt(t.reward)} F`}
                  </button>
                ) : (
                  <span className="inline-block text-[11px] font-black px-3 py-1.5 rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.15)' }}>Non atteint</span>
                )}
              </div>
            </article>
          ))}
        </section>

        {/* Filleuls */}
        <section className="space-y-3">
          <h2 className="font-black" style={{ color: '#0f172a' }}>Mes filleuls directs</h2>
          {(summary?.filleuls || []).length === 0 && <p className="text-sm py-4" style={MUTED}>Partage ton lien pour voir tes filleuls ici.</p>}
          <ul className="space-y-2">
            {(summary?.filleuls || []).map((f, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl p-3 min-w-0" style={CARD}>
                <span className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-black" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5)', color: '#ffffff' }}>{(f.name || '?').charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold truncate">{f.name}</p>
                  <p className="text-[10px]" style={MUTED}>Inscrit le {new Date(f.joined).toLocaleDateString('fr-FR')}</p>
                </div>
                {f.premium
                  ? <span className="shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full" style={{ backgroundColor: '#d1fae5', color: '#047857' }}>Premium</span>
                  : <span className="shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full" style={{ backgroundColor: '#fef3c7', color: '#b45309' }}>En attente</span>}
              </li>
            ))}
          </ul>
        </section>

        {/* Plan de parrainage */}
        <ReferralPlan />
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 rounded-full shadow-xl text-sm font-black max-w-[90%] text-center" style={{ backgroundColor: toast.ok ? '#10b981' : '#e11d48', color: '#ffffff' }}>{toast.t}</div>}
    </main>
  )
}
