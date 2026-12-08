'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'

type Tier = { num: number; name: string; threshold: number; reward: number; tagline: string; reached: boolean; paid: boolean; claimable: boolean }

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')
// Couleur de la machine par palier (du plus simple au plus rare)
const TONE: Record<number, { a: string; b: string; led: string }> = {
  1: { a: '#b45309', b: '#f59e0b', led: '#fbbf24' },
  2: { a: '#64748b', b: '#cbd5e1', led: '#e2e8f0' },
  3: { a: '#a16207', b: '#facc15', led: '#fde047' },
  4: { a: '#0f766e', b: '#5eead4', led: '#2dd4bf' },
  5: { a: '#1d4ed8', b: '#38bdf8', led: '#7dd3fc' },
  6: { a: '#047857', b: '#4ade80', led: '#86efac' },
  7: { a: '#be123c', b: '#fb7185', led: '#fda4af' },
  8: { a: '#6d28d9', b: '#e879f9', led: '#f0abfc' },
}

/** Paliers Gold, présentés comme des machines : roue qui tourne quand le palier est atteint, voyants, jauge et démarrage. */
export default function GoldTiers({ onChanged }: { onChanged?: () => void }) {
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [count, setCount] = useState(0)
  const [tiers, setTiers] = useState<Tier[]>([])
  const [busy, setBusy] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('gold_status')
    if (data?.success) { setCount(data.count); setTiers(data.tiers || []) }
    setLoading(false)
  }, [supabase])

  useEffect(() => { load() }, [load])

  const claim = async (t: Tier) => {
    if (busy !== null) return
    setBusy(t.num)
    const { data, error } = await supabase.rpc('gold_claim', { p_tier: t.num })
    setBusy(null)
    if (error || !data?.success) { setMsg({ t: data?.error || error?.message || 'Récupération impossible', ok: false }); return }
    setMsg({ t: `${fmt(data.amount)} F ajoutés à ton solde`, ok: true })
    await load()
    onChanged?.()
  }

  if (loading) return <div className="py-8 flex justify-center"><div className="w-7 h-7 border-4 border-slate-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <div className="space-y-4">
      <style>{`@keyframes gspin { to { transform: rotate(360deg); } }
        @keyframes gblink { 0%,100% { opacity: 1; } 50% { opacity: .35; } }
        @media (prefers-reduced-motion: reduce) { .gmach * { animation: none !important; } }`}</style>

      {tiers.map((t) => {
        const tone = TONE[t.num] || TONE[1]
        const remaining = Math.max(0, t.threshold - count)
        const pct = Math.min(100, Math.round((count / t.threshold) * 100))
        const ledColor = t.paid ? '#22c55e' : t.claimable ? tone.led : t.reached ? tone.led : '#475569'
        return (
          <article key={t.num} className="gmach relative overflow-hidden rounded-[28px] p-4" style={{ background: 'linear-gradient(160deg,#1e293b,#0f172a 70%)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 14px 30px -12px rgba(15,23,42,0.5)', color: '#f8fafc' }}>
            {/* Panneau : nom et voyants */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: '#94a3b8' }}>Machine {t.num}</p>
                <p className="text-lg font-black truncate" style={{ color: '#ffffff' }}>{t.name}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: ledColor, boxShadow: t.reached ? `0 0 10px ${ledColor}` : 'none', animation: t.claimable ? 'gblink 1.2s ease-in-out infinite' : undefined }} />
                <span className="text-[10px] font-black" style={{ color: t.paid ? '#86efac' : t.claimable ? tone.led : '#64748b' }}>{t.paid ? 'ARRÊTÉE' : t.claimable ? 'PRÊTE' : t.reached ? 'EN MARCHE' : 'VEILLE'}</span>
              </div>
            </div>

            {/* Rotor : tourne quand la machine est active */}
            <div className="my-4 flex justify-center">
              <div className="relative w-36 h-36 rounded-full flex items-center justify-center" style={{ background: 'radial-gradient(circle at 50% 40%,#334155,#0f172a 70%)', boxShadow: 'inset 0 0 0 6px #0b1220, inset 0 0 0 8px #334155' }}>
                <svg viewBox="0 0 120 120" className="w-28 h-28" style={{ animation: t.reached && !t.paid ? 'gspin 2.4s linear infinite' : t.paid ? 'gspin 9s linear infinite' : undefined, opacity: t.reached ? 1 : 0.45 }}>
                  <defs>
                    <linearGradient id={`blade-${t.num}`} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor={tone.b} /><stop offset="1" stopColor={tone.a} /></linearGradient>
                  </defs>
                  {[0, 60, 120, 180, 240, 300].map((a) => (
                    <path key={a} d="M60 60 C 70 30, 92 26, 104 40 C 86 46, 76 56, 60 60 Z" fill={`url(#blade-${t.num})`} transform={`rotate(${a} 60 60)`} />
                  ))}
                  <circle cx="60" cy="60" r="12" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
                  <circle cx="60" cy="60" r="4" fill={tone.a} />
                </svg>
                <span className="absolute -bottom-1 px-2 py-0.5 rounded-full text-[10px] font-black" style={{ backgroundColor: '#0b1220', color: tone.led, border: `1px solid ${tone.a}` }}>+{fmt(t.reward)} F</span>
              </div>
            </div>

            {/* Jauge */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px]" style={{ color: '#94a3b8' }}>
                <span>{fmt(Math.min(count, t.threshold))} / {fmt(t.threshold)} filleuls directs</span>
                <span style={{ color: '#e2e8f0' }}>{pct}%</span>
              </div>
              <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: '#0b1220', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.6)' }}>
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: `linear-gradient(90deg,${tone.a},${tone.b})` }} />
              </div>
              <p className="text-[11px]" style={{ color: '#94a3b8' }}>{remaining > 0 ? `Encore ${fmt(remaining)} filleul(s) pour démarrer` : 'Seuil atteint'}</p>
            </div>

            {/* Commande */}
            <div className="mt-4">
              {t.paid ? (
                <div className="w-full py-3 rounded-2xl text-center text-xs font-black" style={{ backgroundColor: '#052e16', color: '#86efac', border: '1px solid #166534' }}>GAIN RÉCUPÉRÉ</div>
              ) : t.claimable ? (
                <button onClick={() => claim(t)} disabled={busy !== null} className="w-full py-3.5 rounded-2xl font-black text-sm tracking-wider active:scale-[0.98] transition disabled:opacity-60" style={{ background: `linear-gradient(180deg,${tone.b},${tone.a})`, color: '#ffffff', boxShadow: `0 8px 20px -6px ${tone.a}` }}>
                  {busy === t.num ? 'DÉMARRAGE…' : `DÉMARRER · RÉCUPÉRER ${fmt(t.reward)} F`}
                </button>
              ) : (
                <div className="w-full py-3 rounded-2xl text-center text-xs font-black" style={{ backgroundColor: '#0b1220', color: '#64748b', border: '1px solid #1e293b' }}>{t.reached ? 'EN ATTENTE' : 'VERROUILLÉE'}</div>
              )}
            </div>
          </article>
        )
      })}

      {tiers.length === 0 && <p className="text-center text-sm py-6" style={{ color: '#64748b' }}>Les machines arrivent bientôt.</p>}
      {msg && <p className="text-center text-xs font-black" style={{ color: msg.ok ? '#047857' : '#be123c' }}>{msg.t}</p>}
    </div>
  )
}
