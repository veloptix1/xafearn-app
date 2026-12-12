'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { moneyFusionEnabled, startMoneyFusion } from '@/lib/moneyfusion'
import { openExternal } from '@/lib/payments'

/** Bouton de paiement MoneyFusion : affiché seulement si l'admin l'a activé. Un formulaire demande le nom et le téléphone. */
export default function MoneyFusionCheckout({ kind, amount, label }: { kind: 'recharge' | 'activation'; amount?: number; label: string }) {
  const [supabase] = useState(() => createClient())
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    moneyFusionEnabled(supabase).then(setEnabled)
    supabase.auth.getUser().then(async ({ data }: any) => {
      if (!data?.user) return
      const { data: p } = await supabase.from('profiles').select('full_name, phone').eq('id', data.user.id).single()
      if (p) { setName(p.full_name || ''); setPhone(p.phone || '') }
    })
  }, [supabase])

  if (!enabled) return null

  const send = async () => {
    const nomclient = name.trim()
    const numeroSend = phone.replace(/\D/g, '')
    if (nomclient.length < 3) return setMsg('Indique ton nom complet.')
    if (numeroSend.length < 8) return setMsg('Indique un numéro de téléphone valide.')
    setBusy(true)
    setMsg(null)
    try {
      const url = await startMoneyFusion(kind, amount, { nomclient, numeroSend })
      await openExternal(url)
      setOpen(false)
    } catch (e: any) {
      setMsg(e?.message || 'Paiement impossible pour le moment.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-4 font-black text-white shadow-lg shadow-sky-500/30">
        {label}
      </button>
    )
  }

  return (
    <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 space-y-3">
      <p className="text-sm font-black text-slate-900">Tes informations pour le paiement</p>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom complet" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm" />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Numéro de téléphone" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm" />
      {msg && <p className="text-xs font-bold text-rose-600">{msg}</p>}
      <button type="button" disabled={busy} onClick={send} className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-4 font-black text-white disabled:opacity-50">
        {busy ? 'Ouverture…' : 'Envoyer et payer'}
      </button>
    </div>
  )
}
