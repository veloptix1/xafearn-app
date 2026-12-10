'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { uploadImageToCloudinary } from '@/lib/cloudinary'

type Member = { user_id: string; is_admin: boolean; full_name: string; phone: string | null }

/** Paramètres du groupe : admins = tout modifier ; membres = voir et quitter. */
export default function GroupeSettingsPage() {
  const router = useRouter()
  // Identifiant du groupe lu dans l'adresse (#id) : nécessaire pour l'export statique
  const [id, setId] = useState<string>('')
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [me, setMe] = useState('')
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)
  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  const amAdmin = members.some((m) => m.user_id === me && m.is_admin)

  useEffect(() => {
    const read = () => setId(window.location.hash.replace('#', '').trim())
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const load = useCallback(async () => {
    if (!id) return
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return router.replace('/login')
    setMe(session.user.id)
    const { data: c } = await supabase.from('conversations').select('group_name, group_avatar_url, is_group').eq('id', id).single()
    if (!c?.is_group) return router.replace('/dashboard/messages')
    setName(c.group_name || '')
    setAvatar(c.group_avatar_url || null)
    const { data: ps } = await supabase.from('conversation_participants').select('user_id, is_admin, profiles(full_name, phone)').eq('conversation_id', id)
    setMembers((ps || []).map((p: any) => ({
      user_id: p.user_id, is_admin: !!p.is_admin,
      full_name: p.profiles?.full_name || 'Membre', phone: p.profiles?.phone || null,
    })).sort((a, b) => Number(b.is_admin) - Number(a.is_admin)))
    setLoading(false)
  }, [supabase, id, router])

  useEffect(() => { void load() }, [load])

  const saveInfo = async (newAvatar?: string) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('group_update_info', { p_conv: id, p_name: name, p_avatar: newAvatar ?? avatar ?? '' })
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Enregistrement impossible', false)
    flash('Groupe mis à jour')
    void load()
  }

  const pickAvatar = async (file: File) => {
    setBusy(true)
    try {
      const url = await uploadImageToCloudinary(file)
      setAvatar(url)
      setBusy(false)
      await saveInfo(url)
    } catch (e: any) {
      setBusy(false)
      flash(e.message || 'Photo non envoyée', false)
    }
  }

  const addMember = async () => {
    if (!phone.trim()) return
    setBusy(true)
    const { data, error } = await supabase.rpc('group_add_member', { p_conv: id, p_phone: phone.trim() })
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Ajout impossible', false)
    setPhone('')
    flash('Membre ajouté')
    void load()
  }

  const manage = async (userId: string, action: 'remove' | 'promote' | 'demote') => {
    if (action === 'remove' && !confirm('Retirer ce membre du groupe ?')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('group_manage_member', { p_conv: id, p_user: userId, p_action: action })
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Action impossible', false)
    void load()
  }

  const leave = async () => {
    if (!confirm('Quitter ce groupe ?')) return
    const { data, error } = await supabase.rpc('group_leave', { p_conv: id })
    if (error || !data?.success) return flash(data?.error || error?.message || 'Impossible de quitter', false)
    router.replace('/dashboard/messages')
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-dvh bg-slate-50 pb-24 text-slate-900">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <button onClick={() => (window.history.length > 1 ? router.back() : router.push('/dashboard/messages'))} aria-label="Retour" className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">←</button>
        <h1 className="font-black">Infos du groupe</h1>
      </header>

      <div className="px-4 pt-5 space-y-5 max-w-md mx-auto">
        {/* Logo et nom */}
        <section className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4 text-center">
          <div className="relative w-24 h-24 mx-auto">
            {avatar
              ? <img src={avatar} alt="" className="w-24 h-24 rounded-full object-cover bg-slate-100" />
              : <div className="w-24 h-24 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center text-white text-3xl font-black">{(name || 'G').charAt(0).toUpperCase()}</div>}
            {amAdmin && (
              <label className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-sky-500 text-white flex items-center justify-center cursor-pointer shadow">
                ✎
                <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickAvatar(f); e.target.value = '' }} />
              </label>
            )}
          </div>
          {amAdmin ? (
            <div className="space-y-2">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="w-full text-center font-black text-lg bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-sky-500" />
              <button onClick={() => saveInfo()} disabled={busy} className="w-full py-3 rounded-xl bg-sky-500 text-white font-black disabled:opacity-50">Enregistrer le nom</button>
            </div>
          ) : (
            <p className="font-black text-lg">{name}</p>
          )}
          <p className="text-xs text-slate-500">{members.length} membre{members.length > 1 ? 's' : ''}</p>
        </section>

        {/* Ajouter un membre (admin) */}
        {amAdmin && (
          <section className="bg-white border border-slate-200 rounded-3xl p-5 space-y-3">
            <p className="font-black">Ajouter un membre</p>
            <div className="flex gap-2">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Numéro de téléphone" inputMode="tel" className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-3 text-sm outline-none focus:border-sky-500" />
              <button onClick={addMember} disabled={busy || !phone.trim()} className="shrink-0 px-4 rounded-xl bg-sky-500 text-white font-black text-sm disabled:opacity-40">Ajouter</button>
            </div>
          </section>
        )}

        {/* Membres */}
        <section className="bg-white border border-slate-200 rounded-3xl p-5 space-y-3">
          <p className="font-black">Membres</p>
          <ul className="space-y-3">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 min-w-0">
                <span className="shrink-0 w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 text-white flex items-center justify-center font-black">{m.full_name.charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold truncate">{m.full_name}{m.user_id === me ? ' (toi)' : ''}</p>
                  {m.is_admin && <p className="text-[10px] font-black text-sky-600">Administrateur</p>}
                </div>
                {amAdmin && m.user_id !== me && (
                  <div className="shrink-0 flex flex-col gap-1">
                    {m.is_admin
                      ? <button onClick={() => manage(m.user_id, 'demote')} disabled={busy} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100">Retirer admin</button>
                      : <button onClick={() => manage(m.user_id, 'promote')} disabled={busy} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-sky-50 text-sky-700">Nommer admin</button>}
                    <button onClick={() => manage(m.user_id, 'remove')} disabled={busy} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-rose-50 text-rose-600">Retirer</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <button onClick={leave} className="w-full py-3 rounded-2xl bg-white border border-rose-200 text-rose-600 font-black">Quitter le groupe</button>
      </div>

      {toast && <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 rounded-full shadow-xl text-sm font-black max-w-[90%] text-center text-white ${toast.ok ? 'bg-emerald-500' : 'bg-rose-500'}`}>{toast.t}</div>}
    </main>
  )
}
