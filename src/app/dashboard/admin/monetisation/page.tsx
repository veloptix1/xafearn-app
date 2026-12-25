'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Rule = { id: string; text: string; position: number; auto_key: string | null; target: number | null; active: boolean }
type Cond = { id: string; title: string; position: number; active: boolean; rules: Rule[] }

/** Admin : réglages, conditions et règles de monétisation, et décisions par membre. */
export default function AdminMonetisationPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState({ button_min_invites: 10, monetize_min_invites: 20 })
  const [conds, setConds] = useState<Cond[]>([])
  const [newCond, setNewCond] = useState('')
  const [newRule, setNewRule] = useState<Record<string, string>>({})
  const [newAuto, setNewAuto] = useState<Record<string, string>>({})
  const AUTO_OPTIONS: { v: string; label: string }[] = [
    { v: '', label: 'Validée par un admin' },
    { v: 'phone_set', label: 'Téléphone renseigné (auto)' },
    { v: 'name_set', label: 'Nom renseigné (auto)' },
    { v: 'not_banned', label: 'Compte non suspendu (auto)' },
    { v: 'invites_min', label: 'Nombre d’invités (auto)' },
    { v: 'invitees_phone', label: 'Invités avec téléphone confirmé (auto)' },
    { v: 'invitees_logged', label: 'Invités connectés (auto)' },
    { v: 'posts_28d', label: 'Publications sur 28 jours (auto)' },
  ]
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<any[]>([])
  const [user, setUser] = useState<any>(null)
  const [pending, setPending] = useState<any[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const show = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 3000) }

  const loadPending = useCallback(async () => {
    const { data } = await supabase.rpc('admin_monet_pending')
    setPending(Array.isArray(data) ? data : [])
  }, [supabase])

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_monet_list')
    if (data) {
      setConfig({ button_min_invites: data.config?.button_min_invites ?? 10, monetize_min_invites: data.config?.monetize_min_invites ?? 20 })
      setConds(data.conditions || [])
    }
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!(prof?.role === 'admin' || prof?.is_admin)) return router.replace('/dashboard')
      await load()
      await loadPending()
      setLoading(false)
    })()
  }, [supabase, router, load, loadPending])

  const decidePending = async (userId: string, status: 'approved' | 'rejected') => {
    const { data, error } = await supabase.rpc('admin_monet_decide', { p_user: userId, p_status: status, p_note: null })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : (status === 'approved' ? 'Monétisation acceptée' : 'Demande refusée'))
    await loadPending()
  }

  const saveSettings = async () => {
    const { data, error } = await supabase.rpc('admin_monet_settings_save', { p: config })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Réglages enregistrés')
  }
  const addCond = async () => {
    if (!newCond.trim()) return
    const { data, error } = await supabase.rpc('admin_monet_condition_save', { p: { title: newCond, position: conds.length + 1, active: true } })
    if (error || !data?.success) return show('Erreur : ' + (error?.message || data?.error))
    setNewCond(''); show('Condition ajoutée'); await load()
  }
  const delCond = async (id: string) => {
    if (!confirm('Supprimer cette condition et ses règles ?')) return
    await supabase.rpc('admin_monet_condition_delete', { p_id: id }); await load()
  }
  const addRule = async (c: Cond) => {
    const text = newRule[c.id]?.trim()
    if (!text) return
    const auto = newAuto[c.id] || null
    const { data, error } = await supabase.rpc('admin_monet_rule_save', { p: { condition_id: c.id, text, position: c.rules.length + 1, active: true, auto_key: auto, target: auto === 'posts_28d' ? 12 : null } })
    if (error || !data?.success) return show('Erreur : ' + (error?.message || data?.error))
    setNewRule({ ...newRule, [c.id]: '' }); await load()
  }
  const delRule = async (id: string) => { await supabase.rpc('admin_monet_rule_delete', { p_id: id }); await load() }
  const toggleRule = async (c: Cond, r: Rule) => {
    await supabase.rpc('admin_monet_rule_save', { p: { id: r.id, condition_id: c.id, text: r.text, position: r.position, auto_key: r.auto_key, target: r.target, active: !r.active } })
    await load()
  }

  const searchUsers = async () => {
    const q = search.trim()
    if (q.length < 2) return
    const { data } = await supabase.from('profiles').select('id, full_name, phone').ilike('full_name', `%${q}%`).limit(10)
    setFound(data || [])
  }
  const openUser = async (id: string) => {
    const { data } = await supabase.rpc('admin_monet_user', { p_user: id })
    setUser({ id, ...data })
  }
  const setCheck = async (ruleId: string, ok: boolean) => {
    await supabase.rpc('admin_monet_rule_check', { p_user: user.id, p_rule: ruleId, p_ok: ok })
    await openUser(user.id)
  }
  const decide = async (status: string) => {
    const { data, error } = await supabase.rpc('admin_monet_decide', { p_user: user.id, p_status: status, p_note: null })
    show(error || !data?.success ? 'Erreur : ' + (error?.message || data?.error) : 'Décision enregistrée')
    await openUser(user.id)
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">←</Link>
        <h1 className="font-bold flex-1">Monétisation</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="space-y-2">
          <p className="font-black text-sm">Demandes en attente ({pending.length})</p>
          {pending.length === 0 && <p className="text-sm text-slate-500">Aucune demande en attente.</p>}
          {pending.map((r) => (
            <div key={r.user_id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-black text-sm truncate">{r.nom}</p>
                <span className="text-[11px] text-slate-500">{r.invites} invité(s)</span>
              </div>
              <p className="text-[11px] text-slate-500">{r.telephone || 'sans téléphone'}</p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => decidePending(r.user_id, 'approved')} className="py-2 rounded-xl bg-emerald-500 text-white text-xs font-black">Accepter</button>
                <button onClick={() => decidePending(r.user_id, 'rejected')} className="py-2 rounded-xl bg-rose-500 text-white text-xs font-black">Refuser</button>
              </div>
            </div>
          ))}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-black text-sm">Réglages</p>
          <label className="block text-xs text-slate-600">Bouton visible à partir de (invités)
            <input type="number" value={config.button_min_invites} onChange={(e) => setConfig({ ...config, button_min_invites: Number(e.target.value) })} className="mt-1 w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          </label>
          <label className="block text-xs text-slate-600">Monétisation possible à partir de (invités)
            <input type="number" value={config.monetize_min_invites} onChange={(e) => setConfig({ ...config, monetize_min_invites: Number(e.target.value) })} className="mt-1 w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
          </label>
          <button onClick={saveSettings} className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-xl text-sm">Enregistrer les réglages</button>
        </section>

        <section className="space-y-3">
          <p className="font-black text-sm">Conditions et règles</p>
          {conds.map((c) => (
            <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-black text-sm">{c.title}</p>
                <button onClick={() => delCond(c.id)} className="text-[11px] font-bold text-rose-600">Supprimer</button>
              </div>
              {c.rules.map((r) => (
                <div key={r.id} className="flex items-center gap-2 text-xs">
                  <span className="flex-1">{r.text}{r.auto_key && <span className="ml-1 text-sky-700 font-bold">(auto : {r.target ?? 'réglage'} invités)</span>}</span>
                  <button onClick={() => toggleRule(c, r)} className={`font-bold ${r.active ? 'text-emerald-700' : 'text-slate-400'}`}>{r.active ? 'Active' : 'Inactive'}</button>
                  <button onClick={() => delRule(r.id)} className="font-bold text-rose-600">×</button>
                </div>
              ))}
              <div className="flex gap-2">
                <input value={newRule[c.id] || ''} onChange={(e) => setNewRule({ ...newRule, [c.id]: e.target.value })} placeholder="Nouvelle règle" className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
                <select value={newAuto[c.id] || ''} onChange={(e) => setNewAuto({ ...newAuto, [c.id]: e.target.value })} className="w-28 p-2 bg-slate-50 border border-slate-200 rounded-xl text-[10px]">
                  {AUTO_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
                <button onClick={() => addRule(c)} className="px-3 rounded-xl bg-slate-900 text-white text-xs font-bold">Ajouter</button>
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <input value={newCond} onChange={(e) => setNewCond(e.target.value)} placeholder="Nouvelle condition" className="flex-1 p-2.5 bg-white border border-slate-200 rounded-xl text-sm" />
            <button onClick={addCond} className="px-4 rounded-xl bg-sky-600 text-white text-sm font-bold">Ajouter</button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="font-black text-sm">Décider pour un membre</p>
          <div className="flex gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom du membre" className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            <button onClick={searchUsers} className="px-4 rounded-xl bg-slate-900 text-white text-sm font-bold">Chercher</button>
          </div>
          {found.map((f) => (
            <button key={f.id} onClick={() => openUser(f.id)} className="w-full text-left p-2.5 rounded-xl bg-slate-50 text-sm font-bold">{f.full_name || 'Membre'}</button>
          ))}
          {user && (
            <div className="space-y-3 pt-2">
              <p className="text-xs text-slate-600">Invités : <b>{user.invites_total}</b> · Statut : <b>{user.status}</b></p>
              {(user.conditions || []).map((c: any) => (
                <div key={c.id} className="space-y-1">
                  <p className="text-xs font-black">{c.title}</p>
                  {c.rules.map((r: any) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex-1">{r.text}</span>
                      {r.auto ? <span className={`font-black ${r.ok ? 'text-emerald-700' : 'text-slate-400'}`}>{r.ok ? 'Auto ✓' : 'Auto'}</span>
                        : <input type="checkbox" checked={r.ok} onChange={(e) => setCheck(r.id, e.target.checked)} />}
                    </div>
                  ))}
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => decide('approved')} className="py-2 rounded-xl bg-emerald-500 text-white text-xs font-black">Accepter</button>
                <button onClick={() => decide('rejected')} className="py-2 rounded-xl bg-rose-500 text-white text-xs font-black">Refuser</button>
                <button onClick={() => decide('none')} className="py-2 rounded-xl bg-slate-200 text-xs font-black">Réinitialiser</button>
              </div>
            </div>
          )}
        </section>
        {msg && <p className="text-center text-xs font-bold text-slate-600">{msg}</p>}
      </div>
    </main>
  )
}
