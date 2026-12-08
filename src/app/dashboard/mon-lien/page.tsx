'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink, shareMessage } from '@/lib/share'
import ReferralPlan from '@/components/ReferralPlan'

type Fil = { name: string; premium: boolean; joined: string }
type Summary = { pending_fcfa: number; pending_count: number; filleuls: Fil[] }

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

/** Mon lien : suit le mode clair ou sombre choisi par l'utilisateur (classes de l'app). */
export default function MonLienPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState('')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [wd, setWd] = useState<any>(null)
  const [wdAmount, setWdAmount] = useState('')
  const [wdBusy, setWdBusy] = useState(false)
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)
  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const [{ data: s }, { data: w }] = await Promise.all([supabase.rpc('referral_summary'), supabase.rpc('my_withdrawal_info')])
    if (s?.success) setSummary(s)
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
    try { await navigator.clipboard.writeText(link); flash('Lien copié') } catch { flash('Copie impossible', false) }
  }
  const share = async () => {
    if (!link) return
    const r = await shareLink(shareMessage.parrainage(), link)
    if (r === 'failed') flash('Partage impossible sur ce téléphone', false)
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

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950"><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh pb-32 overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black">Mon lien</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        {/* Lien */}
        <section className="rounded-3xl p-5 space-y-4 shadow-lg text-white" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Ton lien de parrainage</p>
            <p className="text-sm text-sky-50 mt-1">Chaque personne qui s&apos;inscrit avec ton lien et active son Premium te rapporte.</p>
          </div>
          <div className="rounded-2xl bg-black/20 px-4 py-3 min-w-0">
            <p className="text-[11px] font-mono break-all">{link || 'Lien indisponible'}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={copy} disabled={!link} className="py-3 rounded-2xl bg-white text-indigo-900 font-black text-sm active:scale-95 transition disabled:opacity-50">Copier</button>
            <button onClick={share} disabled={!link} className="py-3 rounded-2xl bg-white/20 text-white font-black text-sm active:scale-95 transition disabled:opacity-50">Partager</button>
          </div>
          <p className="text-[11px] text-sky-100">Code : <span className="font-mono font-black text-white">{code || '—'}</span></p>
        </section>

        {/* En attente / retirable */}
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl p-4 min-w-0 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">En attente</p>
            <p className="text-2xl font-black mt-1 truncate text-slate-900 dark:text-white">{fmt(summary?.pending_fcfa ?? 0)} <span className="text-xs text-slate-500 dark:text-slate-400">F</span></p>
            <p className="text-[10px] mt-1 leading-snug text-slate-600 dark:text-slate-400">{summary?.pending_count ?? 0} filleul(s) qui n&apos;ont pas encore activé</p>
          </div>
          <div className="rounded-2xl p-4 min-w-0 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Retirable</p>
            <p className="text-2xl font-black mt-1 truncate text-slate-900 dark:text-white">{fmt(wd?.retirable ?? 0)} <span className="text-xs text-slate-500 dark:text-slate-400">F</span></p>
            <p className="text-[10px] mt-1 leading-snug text-slate-600 dark:text-slate-400">Gains de filleuls activés</p>
          </div>
        </section>
        <p className="text-[11px] leading-relaxed px-1 text-slate-500 dark:text-slate-400">L&apos;argent « en attente » ne peut pas être retiré. Il devient retirable quand ton filleul active son Premium.</p>

        {/* Retrait */}
        <section className="rounded-3xl p-5 space-y-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-black">Retirer mes gains</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Minimum {fmt(wd?.minimum ?? 2000)} F. Le montant est bloqué dès la demande.</p>
          </div>
          {wd?.pending ? (
            <div className="rounded-2xl p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
              <p className="text-xs font-black text-amber-700 dark:text-amber-300">Demande en cours</p>
              <p className="text-sm font-bold">{fmt(wd.pending.amount)} F · bloqué jusqu&apos;au traitement</p>
            </div>
          ) : (
            <>
              {!wd?.has_phone && <p className="text-xs text-rose-600 dark:text-rose-400">Ajoute ton numéro de téléphone pour retirer.</p>}
              {wd && !wd.account_ok && <p className="text-xs text-amber-700 dark:text-amber-300">Ton compte doit être ouvert depuis au moins 72 h pour retirer.</p>}
              <div className="flex gap-2">
                <input inputMode="numeric" value={wdAmount} onChange={(e) => setWdAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Montant en FCFA" className="flex-1 min-w-0 rounded-xl px-3 py-3 text-sm outline-none border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
                <button onClick={requestWithdraw} disabled={wdBusy || !wd?.has_phone || !wd?.account_ok} className="shrink-0 px-4 rounded-xl bg-sky-500 text-white font-black text-sm disabled:opacity-40 active:scale-95 transition">{wdBusy ? '…' : 'Retirer'}</button>
              </div>
            </>
          )}
          {(wd?.history || []).length > 0 && (
            <ul className="space-y-2">
              {wd.history.map((h: any, i: number) => (
                <li key={i} className="flex items-center justify-between text-xs rounded-xl px-3 py-2 bg-slate-50 dark:bg-slate-800">
                  <span className="font-bold">{fmt(h.amount)} F</span>
                  <span className={`font-black ${h.status === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : h.status === 'rejected' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>{h.status === 'paid' ? 'Envoyé' : h.status === 'rejected' ? 'Refusé' : 'En cours'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Filleuls */}
        <section className="space-y-3">
          <h2 className="font-black">Mes filleuls directs</h2>
          {(summary?.filleuls || []).length === 0 && <p className="text-sm py-4 text-slate-500 dark:text-slate-400">Partage ton lien pour voir tes filleuls ici.</p>}
          <ul className="space-y-2">
            {(summary?.filleuls || []).map((f, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl p-3 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <span className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-black text-white bg-gradient-to-br from-sky-500 to-indigo-600">{(f.name || '?').charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold truncate">{f.name}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Inscrit le {new Date(f.joined).toLocaleDateString('fr-FR')}</p>
                </div>
                {f.premium
                  ? <span className="shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">Premium</span>
                  : <span className="shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">En attente</span>}
              </li>
            ))}
          </ul>
        </section>

        <ReferralPlan />
      </div>

      {toast && <div className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 rounded-full shadow-xl text-sm font-black max-w-[90%] text-center text-white ${toast.ok ? 'bg-emerald-500' : 'bg-rose-500'}`}>{toast.t}</div>}
    </main>
  )
}
