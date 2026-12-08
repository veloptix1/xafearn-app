'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Plan = { price: number; l1: number; l2: number; l3: number }

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

/** Plan de parrainage : montants fixes par niveau. Thème clair fixe, identique quel que soit le mode du téléphone. */
export default function ReferralPlan() {
  const [supabase] = useState(() => createClient())
  const [plan, setPlan] = useState<Plan | null>(null)

  useEffect(() => {
    supabase.rpc('get_referral_plan').then(({ data }: any) => {
      if (data) setPlan({ price: Number(data.price), l1: Number(data.l1), l2: Number(data.l2), l3: Number(data.l3) })
    })
  }, [supabase])

  if (!plan) return <div className="h-40 rounded-3xl bg-white border border-slate-200" />

  const levels = [
    { n: 1, amount: plan.l1, label: 'Ton filleul direct', color: '#0ea5e9' },
    { n: 2, amount: plan.l2, label: 'Le filleul de ton filleul', color: '#6366f1' },
    { n: 3, amount: plan.l3, label: 'Le troisième niveau', color: '#f59e0b' },
  ]

  return (
    <section className="rounded-3xl border border-slate-200 p-5 space-y-5" style={{ backgroundColor: 'rgba(255,255,255,0.05)', color: '#f8fafc', border: '1px solid rgba(255,255,255,0.1)' }}>
      <div className="space-y-1">
        <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: '#38bdf8' }}>Parrainage à 3 niveaux</p>
        <h2 className="text-lg font-black leading-snug" style={{ color: '#f8fafc' }}>Chaque activation de ton réseau te rapporte</h2>
        <p className="text-xs" style={{ color: '#94a3b8' }}>Quand un membre active son Premium ({fmt(plan.price)} F), les parrains au-dessus de lui reçoivent un montant fixe.</p>
      </div>

      {/* Schéma */}
      <div className="rounded-2xl p-3" style={{ backgroundColor: '#f1f5f9' }}>
        <svg viewBox="0 0 320 200" className="w-full h-auto" role="img" aria-label="Schéma des 3 niveaux">
          <g stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 4" fill="none">
            <path d="M160 36 V66 M160 66 H90 M160 66 H230 M90 66 V96 M230 66 V96 M90 96 V132 M230 96 V132" />
          </g>
          <rect x="112" y="12" width="96" height="26" rx="13" fill="#f59e0b" />
          <text x="160" y="29" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a">Toi</text>
          <rect x="44" y="96" width="92" height="24" rx="12" fill="#0ea5e9" />
          <text x="90" y="112" textAnchor="middle" fontSize="10" fontWeight="800" fill="#ffffff">{`N1 · +${fmt(plan.l1)} F`}</text>
          <rect x="184" y="96" width="92" height="24" rx="12" fill="#0ea5e9" />
          <text x="230" y="112" textAnchor="middle" fontSize="10" fontWeight="800" fill="#ffffff">{`N1 · +${fmt(plan.l1)} F`}</text>
          <rect x="34" y="132" width="112" height="22" rx="11" fill="#6366f1" />
          <text x="90" y="147" textAnchor="middle" fontSize="9" fontWeight="800" fill="#ffffff">{`N2 · +${fmt(plan.l2)} F`}</text>
          <rect x="174" y="132" width="112" height="22" rx="11" fill="#6366f1" />
          <text x="230" y="147" textAnchor="middle" fontSize="9" fontWeight="800" fill="#ffffff">{`N2 · +${fmt(plan.l2)} F`}</text>
          <text x="160" y="186" textAnchor="middle" fontSize="9" fill="#64748b">{`N3 · +${fmt(plan.l3)} F : les filleuls des niveaux 2`}</text>
        </svg>
      </div>

      {/* Montants fixes */}
      <div className="rounded-2xl border divide-y overflow-hidden" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
        {levels.map((l) => (
          <div key={l.n} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
            <div className="min-w-0">
              <p className="text-sm font-black" style={{ color: '#f8fafc' }}>Niveau {l.n}</p>
              <p className="text-[11px]" style={{ color: '#94a3b8' }}>{l.label}</p>
            </div>
            <div className="text-right">
              <p className="text-base font-black" style={{ color: l.color }}>+{fmt(l.amount)} F</p>
              <p className="text-[10px]" style={{ color: '#94a3b8' }}>par activation</p>
            </div>
          </div>
        ))}
      </div>

      {/* Exemple */}
      <div className="rounded-2xl p-4 space-y-2" style={{ backgroundColor: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)' }}>
        <p className="text-xs font-black" style={{ color: '#b45309' }}>Exemple</p>
        <p className="text-xs leading-relaxed" style={{ color: '#cbd5e1' }}>
          Ali, ton filleul direct, active son Premium : tu reçois <b>+{fmt(plan.l1)} F</b>.
          Si Ali a lui-même un filleul Premium, tu reçois <b>+{fmt(plan.l2)} F</b> sur son activation, puis <b>+{fmt(plan.l3)} F</b> au troisième niveau.
        </p>
        <p className="text-xs" style={{ color: '#94a3b8' }}>4 filleuls directs qui activent chacun leur Premium : <b style={{ color: '#f8fafc' }}>+{fmt(plan.l1 * 4)} F</b>.</p>
      </div>

      <ul className="space-y-2 text-xs" style={{ color: '#cbd5e1' }}>
        <li>• Le montant est versé quand ton filleul active son Premium, après validation de l&apos;équipe.</li>
        <li>• Un parrain reçoit seulement s&apos;il est lui-même Premium.</li>
        <li>• Chaque versement apparaît dans ton historique.</li>
      </ul>
    </section>
  )
}
