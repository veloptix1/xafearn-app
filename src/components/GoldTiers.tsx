'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Tier = { num: number; name: string; threshold: number; reward: number; tagline: string; reached: boolean; paid: boolean }

const STYLE: Record<number, { from: string; to: string; ring: string }> = {
  1: { from: 'from-amber-700', to: 'to-orange-500', ring: 'ring-orange-400' },
  2: { from: 'from-slate-400', to: 'to-slate-200', ring: 'ring-slate-300' },
  3: { from: 'from-yellow-400', to: 'to-amber-300', ring: 'ring-yellow-300' },
  4: { from: 'from-teal-400', to: 'to-cyan-300', ring: 'ring-teal-300' },
  5: { from: 'from-sky-500', to: 'to-indigo-400', ring: 'ring-sky-300' },
  6: { from: 'from-emerald-500', to: 'to-green-300', ring: 'ring-emerald-300' },
  7: { from: 'from-rose-500', to: 'to-pink-400', ring: 'ring-rose-300' },
  8: { from: 'from-violet-600', to: 'to-fuchsia-400', ring: 'ring-violet-300' },
}

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

/** Paliers gold : progression, récompenses et récapitulatif. Accessible à tous les membres. */
export default function GoldTiers() {
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [count, setCount] = useState(0)
  const [totalPaid, setTotalPaid] = useState(0)
  const [tiers, setTiers] = useState<Tier[]>([])

  useEffect(() => {
    supabase.rpc('gold_status').then(({ data }: any) => {
      if (data?.success) {
        setCount(data.count); setTotalPaid(Number(data.total_paid) || 0); setTiers(data.tiers || [])
      }
      setLoading(false)
    })
  }, [supabase])

  if (loading) return <div className="py-10 flex justify-center"><div className="w-7 h-7 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const next = tiers.find((t) => !t.reached)
  const prev = [...tiers].reverse().find((t) => t.reached)
  const base = prev ? prev.threshold : 0
  const progress = next ? Math.min(100, Math.round(((count - base) / (next.threshold - base)) * 100)) : 100
  const reachedCount = tiers.filter((t) => t.reached).length

  return (
    <div className="space-y-5 px-4 pb-8">
      <style>{`@keyframes gshine { 0% { transform: translateX(-120%) skewX(-20deg); } 100% { transform: translateX(220%) skewX(-20deg); } }
        @keyframes gfloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        @media (prefers-reduced-motion: reduce) { .gmotion * { animation: none !important; } }`}</style>

      {/* Récapitulatif */}
      <section className="rounded-3xl bg-slate-900 text-white p-5 space-y-4 gmotion">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-sky-300">Ton récapitulatif</p>
            <p className="text-3xl font-black mt-1">{fmt(totalPaid)} <span className="text-base text-white/60">FCFA reçus</span></p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black">{count}</p>
            <p className="text-[11px] text-white/60">filleuls directs Premium</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-white/5 p-3"><p className="text-lg font-black">{reachedCount}/{tiers.length}</p><p className="text-[10px] text-white/60">paliers atteints</p></div>
          <div className="rounded-2xl bg-white/5 p-3"><p className="text-lg font-black">{next ? next.threshold - count : 0}</p><p className="text-[10px] text-white/60">{next ? `avant ${next.name}` : 'tous atteints'}</p></div>
        </div>
        {next && (
          <div className="space-y-2">
            <div className="flex justify-between text-[11px] text-white/70"><span>Prochain palier : {next.name}</span><span>{progress}%</span></div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all duration-700" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
      </section>

      {/* Paliers */}
      <section className="space-y-3">
        <div>
          <h2 className="font-black text-slate-900">Les paliers Gold</h2>
          <p className="text-xs text-slate-500">Atteins automatiquement, versés une seule fois. Seuls tes filleuls directs Premium comptent.</p>
        </div>
        {tiers.map((t) => {
          const s = STYLE[t.num] || STYLE[1]
          return (
            <article key={t.num} className={`gmotion relative overflow-hidden rounded-3xl p-4 text-white bg-gradient-to-br ${s.from} ${s.to} ${t.reached ? 'shadow-xl' : 'opacity-70 grayscale-[30%]'}`}>
              {t.reached && <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-1/3 bg-white/25 blur-md" style={{ animation: 'gshine 3.2s ease-in-out infinite' }} />}
              <div className="relative flex items-center gap-4">
                <div className={`shrink-0 w-16 h-16 rounded-full bg-white/20 ring-4 ${s.ring} flex items-center justify-center`} style={{ animation: t.reached ? 'gfloat 3s ease-in-out infinite' : undefined }}>
                  <span className="text-2xl font-black drop-shadow">{t.name.charAt(0)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/80">Palier {t.num}</p>
                  <p className="text-xl font-black leading-tight truncate">{t.name}</p>
                  <p className="text-[11px] text-white/80 truncate">{t.tagline}</p>
                </div>
              </div>
              <div className="relative mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-black/15 p-3">
                  <p className="text-[10px] text-white/70">Condition</p>
                  <p className="text-sm font-black">{fmt(t.threshold)} directs</p>
                </div>
                <div className="rounded-2xl bg-black/15 p-3">
                  <p className="text-[10px] text-white/70">Gain du palier</p>
                  <p className="text-sm font-black">{fmt(t.reward)} F</p>
                </div>
              </div>
              <div className="relative mt-3 flex items-center justify-between">
                <span className="text-[11px] font-black bg-black/25 px-2.5 py-1 rounded-full">
                  {t.paid ? 'Versé' : t.reached ? 'Atteint · en attente de financement' : `Encore ${fmt(t.threshold - count)} directs`}
                </span>
                {t.paid && <span className="text-[11px] font-black">Reçu</span>}
              </div>
            </article>
          )
        })}
        {tiers.length === 0 && <p className="text-center text-sm text-slate-500 py-6">Les paliers arrivent bientôt.</p>}
      </section>
    </div>
  )
}
