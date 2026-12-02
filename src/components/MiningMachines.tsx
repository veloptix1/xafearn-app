'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import MachineArt from '@/components/MachineArt'

type Machine = {
  id: string; art: string; name: string; description: string
  price_coins: number; duration_hours: number; multiplier: number
  bonus_coins: number; auto_claim: boolean
}
type Rental = { machine_id: string; ends_at: string }

export function formatDuration(h: number) {
  if (h < 1) return `${Math.round(h * 60)} min`
  if (h < 48) return `${Number(h.toFixed(1))} h`
  const d = h / 24
  return `${Number(d.toFixed(1))} jours`
}

export function machineAdvantages(m: Pick<Machine, 'multiplier' | 'duration_hours' | 'bonus_coins' | 'auto_claim'>) {
  const list = [`Gain ×${Number(Number(m.multiplier).toFixed(2))} pendant ${formatDuration(Number(m.duration_hours))}`]
  if (m.bonus_coins > 0) list.push(`+${m.bonus_coins} jetons offerts à chaque minage récolté`)
  if (m.auto_claim) list.push('Récolte automatique à la fin du minage')
  list.push('Se cumule avec tes autres machines')
  return list
}

function remaining(endsAt: string, nowMs: number) {
  const ms = new Date(endsAt).getTime() - nowMs
  if (ms <= 0) return 'terminée'
  const h = ms / 3600000
  if (h >= 48) return `${Math.ceil(h / 24)} j restants`
  if (h >= 1) return `${Math.floor(h)} h ${Math.floor((ms % 3600000) / 60000)} min restantes`
  return `${Math.max(1, Math.ceil(ms / 60000))} min restantes`
}

export default function MiningMachines() {
  const [supabase] = useState(() => createClient())
  const [machines, setMachines] = useState<Machine[]>([])
  const [rentals, setRentals] = useState<Rental[]>([])
  const [coins, setCoins] = useState(0)
  const [loading, setLoading] = useState(true)
  const [nowMs, setNowMs] = useState(0)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const [m, r, p] = await Promise.all([
      supabase.from('mining_machines').select('*').order('sort_order', { ascending: true }),
      supabase.from('machine_rentals').select('machine_id, ends_at').eq('user_id', user.id).gt('ends_at', new Date().toISOString()),
      supabase.from('profiles').select('coins_balance').eq('id', user.id).single(),
    ])
    setMachines((m.data as Machine[]) || [])
    setRentals((r.data as Rental[]) || [])
    setCoins(Number(p.data?.coins_balance || 0))
    setNowMs(Date.now())
    setLoading(false)
  }, [supabase])

  useEffect(() => { load() }, [load])

  async function rent(m: Machine) {
    if (busyId) return
    if (confirmId !== m.id) { setConfirmId(m.id); setMsg(null); return }
    setBusyId(m.id); setMsg(null)
    try {
      const { data, error } = await supabase.rpc('rent_machine', { p_machine_id: m.id })
      if (error) throw error
      if (!data?.success) setMsg({ type: 'err', text: data?.error || 'Location impossible.' })
      else {
        setMsg({ type: 'ok', text: `${m.name} est en marche !` })
        window.dispatchEvent(new Event('xafearn:mining-refresh'))
      }
      setConfirmId(null)
      await load()
    } catch (e: any) {
      setMsg({ type: 'err', text: e?.message || 'Erreur réseau, réessaie.' })
    } finally { setBusyId(null) }
  }

  if (loading) {
    return <div className="flex justify-center py-8"><div className="w-6 h-6 border-4 border-slate-200 border-t-sky-500 rounded-full animate-spin"></div></div>
  }
  if (machines.length === 0) return null

  return (
    <section>
      <div className="flex items-end justify-between px-1 mb-2">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Machines à louer</h2>
        <span className="text-[11px] font-bold text-slate-500">Solde : <span className="text-slate-900">{coins.toLocaleString('fr-FR')}</span> jetons</span>
      </div>
      <p className="text-[11px] text-slate-500 px-1 mb-3 leading-relaxed">
        Une machine augmente la vitesse de ton compteur <b>pendant qu'un minage est en cours</b>. Lance ton minage, puis loue une machine.
      </p>

      {msg && (
        <p className={`mb-3 text-xs font-bold text-center rounded-xl px-3 py-2 ${msg.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>{msg.text}</p>
      )}

      <div className="space-y-4">
        {machines.map((m) => {
          const rental = rentals.find((r) => r.machine_id === m.id)
          const active = !!rental
          const tooPoor = coins < m.price_coins
          return (
            <div key={m.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${active ? 'border-emerald-300 ring-2 ring-emerald-100' : 'border-slate-200'}`}>
              <div className="relative bg-gradient-to-b from-slate-100 to-slate-200 px-6 pt-4">
                <MachineArt art={m.art} active={active} className="w-full h-36" />
                <span className="absolute top-3 right-3 bg-slate-900 text-white text-[11px] font-black px-2.5 py-1 rounded-full">
                  ×{Number(Number(m.multiplier).toFixed(2))}
                </span>
                {active && (
                  <span className="absolute top-3 left-3 bg-emerald-500 text-white text-[10px] font-black px-2.5 py-1 rounded-full animate-pulse">EN MARCHE</span>
                )}
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3 mb-1">
                  <h3 className="font-black text-slate-900 text-base">{m.name}</h3>
                  <div className="text-right shrink-0">
                    <p className="font-black text-slate-900 leading-none">{m.price_coins.toLocaleString('fr-FR')} <span className="text-[10px] font-bold text-slate-500">jetons</span></p>
                    <p className="text-[10px] text-slate-500 mt-0.5">pour {formatDuration(Number(m.duration_hours))}</p>
                  </div>
                </div>
                {m.description && <p className="text-xs text-slate-500 mb-3 leading-relaxed">{m.description}</p>}
                <ul className="space-y-1.5 mb-4">
                  {machineAdvantages(m).map((a) => (
                    <li key={a} className="flex items-start gap-2 text-xs text-slate-700">
                      <span className="text-emerald-500 font-black leading-4">✓</span><span>{a}</span>
                    </li>
                  ))}
                </ul>

                {active ? (
                  <div className="w-full py-3 bg-emerald-50 text-emerald-700 font-bold text-sm rounded-xl text-center border border-emerald-200">
                    En location · {remaining(rental!.ends_at, nowMs)}
                  </div>
                ) : (
                  <button
                    onClick={() => rent(m)}
                    disabled={busyId === m.id || tooPoor}
                    className={`w-full py-3 font-black text-sm rounded-xl active:scale-95 transition disabled:opacity-50 ${confirmId === m.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-white'}`}
                  >
                    {busyId === m.id ? 'Location…' : tooPoor ? 'Jetons insuffisants' : confirmId === m.id ? `Confirmer : ${m.price_coins} jetons` : 'Louer cette machine'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
