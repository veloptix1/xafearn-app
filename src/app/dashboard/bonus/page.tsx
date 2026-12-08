'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import GoldTiers from '@/components/GoldTiers'

// Palette de l'onboarding, fixe quel que soit le mode du téléphone
const BG = { background: 'linear-gradient(180deg,#0c4a6e 0%,#0f172a 40%,#0b1020 100%)', color: '#f8fafc' } as const
const CARD = { backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' } as const
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

/** Upgrades : uniquement les machines Gold (pas de parrainage gratuit sur cette page). */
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

  if (loading) return <div className="min-h-dvh flex items-center justify-center" style={BG}><div className="w-9 h-9 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh pb-32 overflow-x-hidden" style={BG}>
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3" style={{ backgroundColor: '#0b1020', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <Link href="/dashboard" className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
          <svg className="w-5 h-5" fill="none" stroke="#e2e8f0" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-black text-lg">Upgrades</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        {/* Récapitulatif */}
        <section className="rounded-3xl p-5 space-y-4" style={{ background: 'linear-gradient(135deg,#0ea5e9,#4f46e5 60%,#312e81)', boxShadow: '0 18px 40px -16px rgba(14,165,233,0.45)' }}>
          <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: '#bae6fd' }}>Gains upgrades reçus</p>
          <p className="text-4xl font-black">{fmt(total)} <span className="text-base" style={{ color: '#bae6fd' }}>FCFA</span></p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-2xl p-3" style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
              <p className="text-lg font-black">{reached}/{totalTiers}</p>
              <p className="text-[10px]" style={{ color: '#e0f2fe' }}>machines activées</p>
            </div>
            <div className="rounded-2xl p-3" style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}>
              <p className="text-lg font-black">{count}</p>
              <p className="text-[10px]" style={{ color: '#e0f2fe' }}>filleuls directs Premium</p>
            </div>
          </div>
        </section>

        <div>
          <h2 className="font-black">Tes machines</h2>
          <p className="text-xs" style={{ color: '#94a3b8' }}>Chaque machine s&apos;active avec tes filleuls directs Premium. Démarre-la pour récupérer le gain.</p>
        </div>

        <GoldTiers />

        <section className="rounded-2xl p-4 text-xs leading-relaxed" style={{ ...CARD, color: '#94a3b8' }}>
          Les machines ne concernent que tes filleuls directs. Les gains se récupèrent sur ton solde, et le retrait se fait depuis <Link href="/dashboard/mon-lien" className="font-bold" style={{ color: '#38bdf8' }}>Mon lien</Link>.
        </section>
      </div>
    </main>
  )
}
