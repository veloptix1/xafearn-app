'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink, shareMessage } from '@/lib/share'
import ReferralPlan from '@/components/ReferralPlan'

export default function MonLienPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState<string>('')
  const [name, setName] = useState<string>('')
  const [price, setPrice] = useState<number>(1000)
  const [direct, setDirect] = useState<{ total: number; premium: number }>({ total: 0, premium: 0 })
  const [toast, setToast] = useState<string | null>(null)
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600) }

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const uid = session.user.id
      const { data: prof } = await supabase.from('profiles').select('referral_code, full_name').eq('id', uid).single()
      setCode(prof?.referral_code || '')
      setName(prof?.full_name || '')
      const { data: cfg } = await supabase.from('app_settings').select('value').eq('key', 'activation_price').maybeSingle()
      if (cfg?.value) setPrice(Number(cfg.value) || 1000)
      const { data: filleuls } = await supabase.from('profiles').select('is_premium').eq('referred_by', uid)
      if (filleuls) setDirect({ total: filleuls.length, premium: filleuls.filter((f: any) => f.is_premium).length })
      setLoading(false)
    })()
  }, [supabase, router])

  const link = code ? `${SITE_URL}/signup?ref=${code}` : ''
  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link); flash('Lien copié') } catch { flash('Copie impossible : sélectionne le lien') }
  }
  const share = async () => {
    if (!link) return
    const r = await shareLink(shareMessage.parrainage(), link)
    if (r === 'failed') flash('Partage impossible sur ce téléphone')
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

  return (
    <main className="min-h-dvh bg-slate-50 pb-32">
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black text-slate-900">Mon lien</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        {/* Lien */}
        <section className="rounded-3xl bg-gradient-to-br from-sky-500 via-indigo-600 to-indigo-800 text-white p-5 space-y-4 shadow-xl shadow-indigo-900/20">
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Ton lien de parrainage</p>
            <p className="text-sm text-white/80 mt-1">Partage-le. Chaque personne qui s&apos;inscrit et active son Premium te rapporte une commission.</p>
          </div>
          <div className="rounded-2xl bg-white/15 backdrop-blur px-4 py-3">
            <p className="text-[11px] font-mono break-all text-white/90">{link || 'Lien indisponible'}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={copy} disabled={!link} className="py-3 rounded-2xl bg-white text-indigo-700 font-black text-sm active:scale-95 transition disabled:opacity-50">Copier le lien</button>
            <button onClick={share} disabled={!link} className="py-3 rounded-2xl bg-white/20 text-white font-black text-sm active:scale-95 transition disabled:opacity-50">Partager</button>
          </div>
          <p className="text-[11px] text-white/70">Code : <span className="font-mono font-black text-white">{code || '—'}</span></p>
        </section>

        {/* Mes filleuls */}
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <p className="text-[11px] font-black text-slate-500 uppercase">Filleuls directs</p>
            <p className="text-2xl font-black text-slate-900 mt-1">{direct.total}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <p className="text-[11px] font-black text-slate-500 uppercase">Déjà Premium</p>
            <p className="text-2xl font-black text-emerald-600 mt-1">{direct.premium}</p>
          </div>
        </section>

        {/* Gains par niveau */}
        <section className="space-y-3">
          <div>
            <h2 className="font-black text-slate-900">Ce que tu gagnes par niveau</h2>
            <p className="text-xs text-slate-500">Sur chaque activation Premium de ton réseau (prix actuel : {fmt(price)} FCFA)</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { n: 1, pct: 50, t: 'Directs' },
              { n: 2, pct: 25, t: 'Niveau 2' },
              { n: 3, pct: 10, t: 'Niveau 3' },
            ].map((l) => (
              <div key={l.n} className="rounded-2xl bg-white border border-slate-200 p-3">
                <p className="text-[10px] font-black text-slate-500 uppercase">{l.t}</p>
                <p className="text-lg font-black text-indigo-600 mt-1">{l.pct}%</p>
                <p className="text-[11px] font-bold text-slate-700 mt-0.5">+{fmt((price * l.pct) / 100)} F</p>
              </div>
            ))}
          </div>
        </section>

        {/* Plan détaillé avec schéma */}
        <ReferralPlan price={price} />

        {/* Conditions */}
        <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
          <p className="font-black text-slate-900 text-sm">Comment ça marche</p>
          <ol className="space-y-2 text-xs text-slate-600 list-decimal pl-4">
            <li>Ton proche s&apos;inscrit avec ton lien.</li>
            <li>Il active son compte Premium.</li>
            <li>Ta commission est versée sur ton solde après validation de l&apos;équipe.</li>
          </ol>
          <p className="text-[11px] text-slate-500">Un parrain reçoit une commission seulement s&apos;il est lui-même Premium.</p>
        </section>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl">{toast}</div>}
    </main>
  )
}
