'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Net = { name: string; enabled: boolean }
type Ctry = { code: string; nom: string; indicatif: string; enabled: boolean; networks: Net[] }
type Chan = { enabled: boolean; countries: Ctry[] }

// Côté admin on voit le vrai nom du fournisseur ; côté membres : « Canal de paiement 1 / 2 »
const SECTIONS = [
  { ch: 'canal1', title: 'SoleasPay', sub: 'Canal 1 — affiché aux membres comme « Canal de paiement 1 »' },
  { ch: 'canal2', title: 'LeekPay', sub: 'Canal 2 — affiché aux membres comme « Canal de paiement 2 »' },
] as const

export default function AdminCanauxPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [channels, setChannels] = useState<Record<string, Chan> | null>(null)
  const [openC, setOpenC] = useState<string | null>(null)
  const [mfOn, setMfOn] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_payment_routes')
    if (error || !data?.success) return showMsg('Chargement impossible')
    setChannels(data.channels)
    const { data: prov } = await supabase.rpc('get_payment_providers')
    if (prov) setMfOn(!!prov.moneyfusion)
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  async function set(ch: string, country: string, network: string, enabled: boolean) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_payment_route_save', { p_channel: ch, p_country: country, p_network: network, p_enabled: enabled })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    await load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const Toggle = ({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) => (
    <button type="button" onClick={onClick} disabled={disabled || busy} className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition disabled:opacity-40 ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white shadow transition ${on ? 'translate-x-5' : ''}`} />
    </button>
  )

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900">Admin - Canaux de paiement</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-black text-slate-900">MoneyFusion</p>
            <p className="text-[11px] text-slate-500">Activé par défaut. Désactivé, il est masqué et refusé ; les autres moyens restent disponibles.</p>
          </div>
          <button type="button" onClick={async () => {
            const next = !mfOn
            const { data, error } = await supabase.rpc('admin_set_provider', { p_key: 'moneyfusion', p_enabled: next })
            if (error || !data?.success) return alert('Erreur : ' + (error?.message || data?.error))
            setMfOn(next)
          }} className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition ${mfOn ? 'bg-emerald-500' : 'bg-slate-300'}`}>
            <span className={`block w-5 h-5 rounded-full bg-white shadow transition ${mfOn ? 'translate-x-5' : ''}`} />
          </button>
        </section>

        <p className="text-[12px] text-slate-500 leading-relaxed">Un canal, un pays ou un réseau désactivé apparaît « Indisponible » pour les membres. Réactive-le quand il revient.</p>

        {channels && SECTIONS.map((sec) => {
          const c = channels[sec.ch]
          return (
            <section key={sec.ch} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 flex items-center justify-between gap-3 border-b border-slate-100">
                <div className="min-w-0">
                  <p className="font-black text-slate-900">{sec.title}</p>
                  <p className="text-[11px] text-slate-500">{sec.sub}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-black px-2 py-1 rounded-full ${c.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>{c.enabled ? 'Actif' : 'Indisponible'}</span>
                  <Toggle on={c.enabled} onClick={() => set(sec.ch, '*', '', !c.enabled)} />
                </div>
              </div>

              {c.countries.map((k) => (
                <div key={k.code} className="border-b border-slate-100 last:border-0">
                  <div className="px-4 py-3 flex items-center gap-3">
                    <button type="button" onClick={() => setOpenC(openC === sec.ch + k.code ? null : sec.ch + k.code)} className="flex-1 min-w-0 text-left">
                      <span className="block text-sm font-bold text-slate-900">{k.nom} <span className="text-slate-400 font-normal">{k.indicatif}</span></span>
                      <span className="block text-[11px] text-slate-500">{k.networks.filter((n) => n.enabled).length}/{k.networks.length} réseaux actifs</span>
                    </button>
                    <Toggle on={k.enabled} onClick={() => set(sec.ch, k.code, '', !k.enabled)} disabled={!c.enabled} />
                  </div>
                  {openC === sec.ch + k.code && (
                    <div className="px-4 pb-3 space-y-2 bg-slate-50">
                      {k.networks.map((n) => (
                        <div key={n.name} className="flex items-center justify-between gap-3 pt-2">
                          <span className={`text-sm ${n.enabled ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{n.name}</span>
                          <Toggle on={n.enabled} onClick={() => set(sec.ch, k.code, n.name, !n.enabled)} disabled={!c.enabled || !k.enabled} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )
        })}
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
