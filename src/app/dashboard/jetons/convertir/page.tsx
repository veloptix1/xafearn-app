'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import PageHeader from '@/components/PageHeader'

const fmt = (n: number) => Number(n || 0).toLocaleString('fr-FR')

/** Convertir des jetons en FCFA sur le solde. Aucun retrait ici : c'est une conversion interne. */
export default function ConvertirPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [coins, setCoins] = useState(0)
  const [balance, setBalance] = useState(0)
  const [rate, setRate] = useState(0.3)
  const [amount, setAmount] = useState('')
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.replace('/login'); return }
    const [p, r] = await Promise.all([
      supabase.from('profiles').select('coins_balance, balance').eq('id', session.user.id).single(),
      supabase.rpc('get_coin_rates'),
    ])
    setCoins(Number(p.data?.coins_balance || 0))
    setBalance(Number(p.data?.balance || 0))
    if (r.data?.fcfa_per_coin) setRate(Number(r.data.fcfa_per_coin))
    setLoading(false)
  }, [supabase, router])

  useEffect(() => { void load() }, [load])

  const n = parseInt(amount || '0', 10)
  const receive = Math.floor(n * rate)
  const valid = n >= 1 && n <= coins

  const convert = async () => {
    if (!valid || busy) return
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('convert_coins_to_balance', { p_coins: n })
    setBusy(false)
    if (error || !data?.success) return setMsg({ text: data?.error || error?.message || 'Conversion impossible.', ok: false })
    setMsg({ text: `Conversion faite : ${fmt(n)} jetons → ${fmt(Math.round(data.fcfa))} FCFA sur ton solde.`, ok: true })
    setAmount('')
    void load()
  }

  if (loading) return <div className="min-h-dvh bg-slate-50 flex items-center justify-center"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh bg-slate-50 pb-28">
      <PageHeader title="Convertir mes jetons" backHref="/dashboard" />
      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center shadow-sm">
            <p className="text-[10px] font-black text-slate-500 uppercase">Mes jetons</p>
            <p className="text-2xl font-black text-amber-600 mt-1">{fmt(coins)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center shadow-sm">
            <p className="text-[10px] font-black text-slate-500 uppercase">Solde FCFA</p>
            <p className="text-2xl font-black text-slate-900 mt-1">{fmt(Math.floor(balance))}</p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
          <div>
            <p className="text-sm font-black text-slate-900">Combien de jetons convertir ?</p>
            <p className="text-[11px] text-slate-500 mt-1">1 jeton = {rate} FCFA. Le montant est ajouté à ton solde FCFA.</p>
          </div>
          <div className="flex gap-2">
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Nombre de jetons" className="flex-1 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-lg font-bold outline-none focus:border-sky-500" />
            <button type="button" onClick={() => setAmount(String(coins))} className="px-3 text-xs font-bold text-sky-600 bg-sky-50 border border-sky-200 rounded-xl">Tout</button>
          </div>
          <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            <span className="text-sm text-emerald-800">Tu reçois</span>
            <span className="font-black text-emerald-800">{fmt(receive)} FCFA</span>
          </div>
          {n > coins && <p className="text-xs text-rose-600 font-bold">Tu n&apos;as pas assez de jetons.</p>}
          <button onClick={convert} disabled={!valid || busy} className="w-full py-4 bg-slate-900 text-white font-black rounded-xl disabled:opacity-40 active:scale-[0.98] transition">
            {busy ? 'Conversion…' : 'Convertir'}
          </button>
          {msg && <p className={`text-sm font-bold rounded-xl px-3 py-2 ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</p>}
        </section>

        <p className="text-[11px] text-slate-500 text-center leading-relaxed px-2">Pour retirer ton argent, utilise la demande de retrait depuis ton solde FCFA. Les jetons ne se retirent pas directement.</p>
      </div>
    </main>
  )
}
