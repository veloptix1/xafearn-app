'use client'

import { useState } from 'react'

type Country = { code: string; nom: string; indicatif: string }

/** Sélecteur de pays avec drapeau, nom et indicatif. Les drapeaux sont chargés depuis flagcdn (images légères). */
export default function CountryPicker({ countries, value, onChange, className = '' }: {
  countries: Country[]
  value: Country
  onChange: (c: Country) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const flag = (code: string) => `https://flagcdn.com/w40/${code.toLowerCase()}.png`

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full h-full min-h-[48px] px-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-slate-900 text-sm font-bold active:scale-[0.98] transition"
      >
        <img src={flag(value.code)} alt="" className="w-6 h-4 object-cover rounded-sm shadow-sm" />
        <span>{value.indicatif}</span>
        <span className="ml-auto text-slate-400 text-xs">▾</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[300] bg-slate-950/60 flex items-end sm:items-center justify-center" onClick={() => setOpen(false)}>
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl max-h-[75dvh] flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)' }}>
            <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
              <p className="font-black text-slate-900">Choisis ton pays</p>
              <button type="button" onClick={() => setOpen(false)} className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-sm font-bold">✕</button>
            </div>
            <div className="overflow-y-auto p-2">
              {countries.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => { onChange(c); setOpen(false) }}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left transition ${c.code === value.code ? 'bg-sky-50' : 'hover:bg-slate-50 active:bg-slate-100'}`}
                >
                  <img src={flag(c.code)} alt="" loading="lazy" className="w-8 h-5 object-cover rounded-sm shadow-sm" />
                  <span className="flex-1 font-semibold text-slate-900 text-sm">{c.nom}</span>
                  <span className="text-slate-500 text-sm font-bold">{c.indicatif}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
