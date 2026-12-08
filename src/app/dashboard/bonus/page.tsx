'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import GoldTiers from '@/components/GoldTiers'

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

/** Upgrades : machines Gold et récapitulatif. Suit le mode clair ou sombre choisi par l'utilisateur. */
export default function BonusUpgradesPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [count, setCount] = useState(0)
  const [reached, setReached] = useState(0)
  const [totalTiers, setTotalTiers] = useState(0)

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data } = await supabase.rpc('gold_status')
      if (data?.success) {
        setTotal(Number(data.total_paid) || 0)
        setCount(data.count || 0)
        setReached((data.tiers || []).filter((t: any) => t.reached).length)
        setTotalTiers((data.tiers || []).length)
      }
      setLoading(false)
    })()
  }, [supabase, router])

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950"><div className="w-9 h-9 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh pb-32 overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black">Upgrades</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        <section className="rounded-3xl p-5 space-y-4 shadow-lg text-white" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)' }}>
          <p className="text-[11px] font-black uppercase tracking-widest text-sky-100">Gains upgrades reçus</p>
          <p className="text-4xl font-black">{fmt(total)} <span className="text-base text-sky-100">FCFA</span></p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-2xl bg-black/20 p-3">
              <p className="text-lg font-black">{reached}/{totalTiers}</p>
              <p className="text-[10px] text-sky-100">machines activées</p>
            </div>
            <div className="rounded-2xl bg-black/20 p-3">
              <p className="text-lg font-black">{count}</p>
              <p className="text-[10px] text-sky-100">filleuls directs Premium</p>
            </div>
          </div>
        </section>

        <div>
          <h2 className="font-black">Tes machines</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Chaque machine s&apos;active avec tes filleuls directs Premium. Démarre-la pour récupérer le gain.</p>
        </div>

        <GoldTiers />

        <section className="rounded-2xl p-4 text-xs leading-relaxed bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
          Les machines ne concernent que tes filleuls directs. Les gains se récupèrent sur ton solde, et le retrait se fait depuis <Link href="/dashboard/mon-lien" className="font-bold text-sky-600 dark:text-sky-400">Mon lien</Link>.
        </section>
      </div>
    </main>
  )
}
