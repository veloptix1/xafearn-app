'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/** Détail d'un membre pour l'admin : invités, Premium, paliers Gold, et modification du solde. */
export default function AdminUserExtras({ userId }: { userId: string }) {
  const [supabase] = useState(() => createClient())
  const [d, setD] = useState<any>(null)
  const [newBal, setNewBal] = useState('')
  const [reason, setReason] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const load = async () => {
    const { data } = await supabase.rpc('admin_user_detail', { p_user: userId })
    if (data) { setD(data); setNewBal(String(data.solde ?? 0)) }
  }
  useEffect(() => { void load() }, [userId])

  const saveBalance = async () => {
    const amt = Number(newBal)
    const { data, error } = await supabase.rpc('admin_set_balance', { p_user: userId, p_amount: amt, p_reason: reason })
    if (error || !data?.success) return setMsg(data?.error || error?.message || 'Modification impossible')
    setMsg(`Solde modifié : ${data.ancien} → ${data.nouveau} F`)
    setReason('')
    void load()
  }

  if (!d) return null
  const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
      <p className="text-sm font-black text-slate-900">Parrainage</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-slate-50 p-2"><p className="text-lg font-black">{d.invites_total}</p><p className="text-[10px] text-slate-500">invités</p></div>
        <div className="rounded-xl bg-emerald-50 p-2"><p className="text-lg font-black text-emerald-700">{d.invites_premium}</p><p className="text-[10px] text-slate-500">Premium</p></div>
        <div className="rounded-xl bg-slate-50 p-2"><p className="text-lg font-black">{d.invites_total - d.invites_premium}</p><p className="text-[10px] text-slate-500">en attente</p></div>
      </div>

      <p className="text-sm font-black text-slate-900 pt-1">Paliers Gold</p>
      <ul className="space-y-1">
        {d.paliers.map((p: any) => (
          <li key={p.num} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
            <span className="font-bold">{p.nom} <span className="font-normal text-slate-500">({p.seuil} filleuls)</span></span>
            <span className={`font-black ${p.recupere ? 'text-emerald-700' : p.atteint ? 'text-sky-700' : 'text-slate-400'}`}>
              {p.recupere ? 'Récupéré' : p.atteint ? 'Débloqué' : 'Non atteint'}
            </span>
          </li>
        ))}
      </ul>

      {d.invites.length > 0 && (
        <>
          <p className="text-sm font-black text-slate-900 pt-1">Ses invités</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {d.invites.map((i: any, k: number) => (
              <li key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="truncate font-bold">{i.nom}</span>
                <span className={`font-black ${i.premium ? 'text-emerald-700' : 'text-amber-600'}`}>{i.premium ? 'Premium' : 'En attente'}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="text-sm font-black text-slate-900 pt-1">Solde : {fmt(d.solde)} F</p>
      <div className="space-y-2">
        <input value={newBal} onChange={(e) => setNewBal(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Nouveau solde (FCFA)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Raison (obligatoire)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button type="button" onClick={saveBalance} disabled={!reason.trim() || newBal === ''} className="w-full rounded-xl bg-slate-900 py-2.5 font-black text-white disabled:opacity-40">Modifier le solde</button>
        {msg && <p className="text-[11px] font-bold text-slate-600">{msg}</p>}
      </div>
    </div>
  )
}
