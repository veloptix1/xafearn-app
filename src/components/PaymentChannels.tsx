'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

export type Method = 'balance' | 'soleaspay' | 'leekpay'
export type Route = { channel: 'canal1' | 'canal2'; country: string; network: string }

type Net = { name: string; enabled: boolean }
type Ctry = { code: string; nom: string; indicatif: string; enabled: boolean; networks: Net[] }
type Chan = { enabled: boolean; countries: Ctry[] }

const flag = (code: string) => `https://flagcdn.com/w40/${code.toLowerCase()}.png`
const METHOD: Record<'canal1' | 'canal2', Method> = { canal1: 'soleaspay', canal2: 'leekpay' }

/**
 * Choix du moyen de paiement pour les membres : « Mon solde », « Canal de paiement 1 », « Canal de paiement 2 ».
 * Chaque canal affiche les pays disponibles ; un pays ou un réseau désactivé est marqué « Indisponible ».
 */
export default function PaymentChannels({ balance, price, value, onChange }: {
  balance: number
  price: number
  value: Method
  onChange: (m: Method, route: Route | null) => void
}) {
  const [supabase] = useState(() => createClient())
  const [channels, setChannels] = useState<Record<string, Chan> | null>(null)
  const [open, setOpen] = useState<'canal1' | 'canal2' | null>(null)
  const [country, setCountry] = useState<Ctry | null>(null)
  const [route, setRoute] = useState<Route | null>(null)

  useEffect(() => {
    supabase.rpc('get_payment_routes').then(({ data }: any) => {
      if (data?.success) setChannels(data.channels)
    })
  }, [supabase])

  const available = (ch: 'canal1' | 'canal2') => {
    const c = channels?.[ch]
    return !!c && c.enabled && c.countries.some((k) => k.enabled)
  }

  const pick = (ch: 'canal1' | 'canal2', c: Ctry, network: string) => {
    const r = { channel: ch, country: c.code, network }
    setRoute(r)
    onChange(METHOD[ch], r)
    setOpen(null)
    setCountry(null)
  }

  const canBalance = balance >= price

  return (
    <div className="space-y-3">
      <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Moyen de paiement</p>

      {/* Mon solde */}
      <button type="button" disabled={!canBalance} onClick={() => onChange('balance', null)}
        className={`w-full flex items-center gap-3 p-4 rounded-2xl border text-left transition active:scale-[0.99] disabled:opacity-50 ${value === 'balance' ? 'border-sky-500 bg-sky-50 shadow-md shadow-sky-500/10' : 'border-slate-200 bg-white'}`}>
        <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center font-black">₣</span>
        <span className="flex-1 min-w-0">
          <span className="block font-black text-slate-900 text-sm">Mon solde</span>
          <span className="block text-[11px] text-slate-500">{canBalance ? 'Paiement immédiat depuis ton solde' : 'Solde insuffisant'}</span>
        </span>
      </button>

      {(['canal1', 'canal2'] as const).map((ch, i) => {
        const ok = available(ch)
        const selected = value === METHOD[ch]
        return (
          <button key={ch} type="button" disabled={!ok} onClick={() => setOpen(ch)}
            className={`w-full flex items-center gap-3 p-4 rounded-2xl border text-left transition active:scale-[0.99] ${selected ? 'border-sky-500 bg-sky-50 shadow-md shadow-sky-500/10' : 'border-slate-200 bg-white'} ${ok ? '' : 'opacity-60'}`}>
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-white ${i === 0 ? 'bg-gradient-to-br from-amber-400 to-orange-500' : 'bg-gradient-to-br from-emerald-500 to-teal-600'}`}>{i + 1}</span>
            <span className="flex-1 min-w-0">
              <span className="block font-black text-slate-900 text-sm">Canal de paiement {i + 1}</span>
              <span className="block text-[11px] text-slate-500">{!channels ? 'Chargement…' : ok ? 'Mobile Money · plusieurs pays' : 'Indisponible pour le moment'}</span>
            </span>
            {ok ? <span className="text-slate-400">›</span> : <span className="text-[10px] font-black text-rose-600 bg-rose-50 px-2 py-1 rounded-full">Indisponible</span>}
          </button>
        )
      })}

      {/* Feuille : pays puis réseau */}
      {open && channels && (
        <div className="fixed inset-0 z-[300] bg-slate-950/60 flex items-end sm:items-center justify-center" onClick={() => { setOpen(null); setCountry(null) }}>
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl max-h-[78dvh] flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)' }}>
            <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
              <p className="font-black text-slate-900">{country ? country.nom : `Canal de paiement ${open === 'canal1' ? 1 : 2}`}</p>
              <button type="button" onClick={() => (country ? setCountry(null) : (setOpen(null)))} className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-sm font-bold">{country ? '‹' : '✕'}</button>
            </div>

            <div className="overflow-y-auto p-2">
              {!country && channels[open].countries.map((k) => (
                <button key={k.code} type="button" disabled={!k.enabled} onClick={() => setCountry(k)}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left ${k.enabled ? 'hover:bg-slate-50 active:bg-slate-100' : 'opacity-50'}`}>
                  <img src={flag(k.code)} alt="" loading="lazy" className="w-8 h-5 object-cover rounded-sm shadow-sm" />
                  <span className="flex-1 font-semibold text-slate-900 text-sm">{k.nom}</span>
                  {k.enabled ? <span className="text-slate-400 text-sm">›</span> : <span className="text-[10px] font-black text-rose-600 bg-rose-50 px-2 py-1 rounded-full">Indisponible</span>}
                </button>
              ))}

              {country && (
                <>
                  <p className="px-3 pt-2 pb-1 text-[11px] font-black text-slate-500 uppercase">Réseaux disponibles</p>
                  {country.networks.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Aucun réseau configuré.</p>}
                  {country.networks.map((n) => (
                    <button key={n.name} type="button" disabled={!n.enabled || !country.enabled} onClick={() => pick(open, country, n.name)}
                      className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left ${n.enabled ? 'hover:bg-slate-50 active:bg-slate-100' : 'opacity-50'}`}>
                      <span className="flex-1 font-semibold text-slate-900 text-sm">{n.name}</span>
                      {n.enabled ? <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full">Choisir</span> : <span className="text-[10px] font-black text-rose-600 bg-rose-50 px-2 py-1 rounded-full">Indisponible</span>}
                    </button>
                  ))}
                  {country.networks.length > 0 && (
                    <button type="button" onClick={() => pick(open, country, '')} className="w-full mt-2 py-3 rounded-xl bg-slate-900 text-white font-bold text-sm">Valider avec ce pays</button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {route && value !== 'balance' && (
        <p className="text-[11px] text-slate-500">Pays choisi : {channels?.[route.channel]?.countries.find((k) => k.code === route.country)?.nom}{route.network ? ` · ${route.network}` : ''}</p>
      )}
    </div>
  )
}
