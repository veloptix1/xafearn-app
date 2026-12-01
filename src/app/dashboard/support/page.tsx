'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

/* eslint-disable @typescript-eslint/no-explicit-any */

const CATEGORIES: [string, string][] = [
  ['retrait', '💸 Retrait'], ['paiement', '💳 Paiement'], ['compte', '👤 Mon compte'], ['tache', '✅ Tâches'],
  ['contestation', '⚖️ Contester une restriction'], ['bug', '🐞 Problème technique'], ['autre', '💬 Autre'],
]
const STATUS: Record<string, [string, string]> = { open: ['En cours', 'bg-amber-100 text-amber-700'], answered: ['Réponse reçue', 'bg-sky-100 text-sky-700'], closed: ['Clos', 'bg-slate-100 text-slate-500'] }
const ago = (iso?: string | null) => {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  return `il y a ${Math.floor(s / 86400)} j`
}

export default function SupportPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [view, setView] = useState<'list' | 'new' | 'thread'>('list')
  const [tickets, setTickets] = useState<any[] | null>(null)
  const [thread, setThread] = useState<any>(null)
  const [form, setForm] = useState({ subject: '', category: 'retrait', message: '' })
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null)

  const flash = (text: string, ok = true) => {
    setNotice({ text, ok })
    setTimeout(() => setNotice(null), 3500)
  }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('support_my_tickets')
    if (error) flash("Le support n'est pas disponible pour le moment.", false)
    setTickets((data as any[]) || [])
  }, [supabase])

  useEffect(() => {
    ;(async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const c = new URLSearchParams(window.location.search).get('c')
      if (c && CATEGORIES.some(([id]) => id === c)) {
        setForm((f) => ({ ...f, category: c, subject: c === 'contestation' ? 'Contestation de la restriction de mon compte' : f.subject }))
        setView('new')
      }
      await load()
    })()
  }, [supabase, router, load])

  const openThread = async (id: string) => {
    const { data } = await supabase.rpc('support_ticket_thread', { p_ticket_id: id })
    if (data?.error) return flash(data.error, false)
    setThread(data)
    setReply('')
    setView('thread')
  }

  const create = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('support_create_ticket', { p_subject: form.subject, p_category: form.category, p_message: form.message })
    setBusy(false)
    if (error || data?.success === false) return flash(data?.error || 'Envoi impossible.', false)
    flash('Demande envoyée. Nous te répondons vite.')
    setForm({ subject: '', category: 'retrait', message: '' })
    await load()
    await openThread(data.id)
  }

  const send = async () => {
    if (!thread) return
    setBusy(true)
    const { data, error } = await supabase.rpc('support_reply', { p_ticket_id: thread.ticket.id, p_message: reply })
    setBusy(false)
    if (error || data?.success === false) return flash(data?.error || 'Envoi impossible.', false)
    await openThread(thread.ticket.id)
    await load()
  }

  const close = async () => {
    if (!thread) return
    await supabase.rpc('support_close', { p_ticket_id: thread.ticket.id })
    flash('Demande clôturée')
    setView('list')
    await load()
  }

  const input = 'w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-sky-400'

  return (
    <main className="min-h-dvh bg-slate-50 pb-10">
      {notice && <div role="status" className={`fixed left-3 right-3 z-[300] px-4 py-3 rounded-xl text-white text-sm font-bold shadow-xl ${notice.ok ? 'bg-emerald-600' : 'bg-red-600'}`} style={{ top: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>{notice.text}</div>}

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 px-3 pb-3 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        {view === 'list' ? (
          <Link href="/dashboard/profil" aria-label="Retour" className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center">‹</Link>
        ) : (
          <button onClick={() => setView('list')} aria-label="Retour" className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center">‹</button>
        )}
        <h1 className="text-lg font-black text-slate-900 flex-1">{view === 'new' ? 'Nouvelle demande' : view === 'thread' ? 'Ma demande' : 'Mes demandes'}</h1>
        {view === 'list' && <button onClick={() => setView('new')} className="px-4 py-2 rounded-xl bg-sky-500 text-white text-xs font-bold">+ Nouvelle</button>}
      </header>

      <div className="max-w-md mx-auto p-4 space-y-3">
        {view === 'list' && (
          <>
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 text-xs text-sky-900 leading-relaxed">
              Un souci avec un retrait, un paiement ou ton compte ? Écris-nous ici : notre équipe te répond et tu es prévenu par notification.
            </div>
            {!tickets ? <p className="text-center text-sm text-slate-500 py-8">Chargement…</p> : tickets.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">Aucune demande pour le moment.</div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {tickets.map((t) => (
                  <button key={t.id} onClick={() => openThread(t.id)} className="w-full text-left p-4 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-slate-900 truncate">{t.subject}</p>
                      <p className="text-[11px] text-slate-500">{ago(t.updated_at)}{t.last_sender === 'staff' && t.status !== 'closed' ? ' · réponse de l\'équipe' : ''}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-md ${STATUS[t.status]?.[1]}`}>{STATUS[t.status]?.[0]}</span>
                  </button>
                ))}
              </div>
            )}
            <Link href="/dashboard/profil/support" className="block text-center text-xs font-bold text-slate-500 py-2">Voir aussi la foire aux questions ›</Link>
          </>
        )}

        {view === 'new' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES.map(([id, label]) => (
                <button key={id} type="button" onClick={() => setForm({ ...form, category: id })} className={`px-3 py-3 rounded-xl border-2 text-xs font-bold text-left ${form.category === id ? 'border-sky-500 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-700'}`}>{label}</button>
              ))}
            </div>
            <input className={input} placeholder="Sujet (ex. Mon retrait n'est pas arrivé)" maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            <textarea className={input} rows={6} maxLength={2000} placeholder="Explique-nous la situation : dates, montants, numéro utilisé…" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            <button onClick={create} disabled={busy} className="w-full py-4 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-60">{busy ? 'Envoi…' : 'Envoyer ma demande'}</button>
          </div>
        )}

        {view === 'thread' && thread && (
          <>
            <div className="flex items-center gap-2">
              <p className="flex-1 font-black text-slate-900">{thread.ticket.subject}</p>
              <span className={`text-[10px] font-bold px-2 py-1 rounded-md ${STATUS[thread.ticket.status]?.[1]}`}>{STATUS[thread.ticket.status]?.[0]}</span>
            </div>
            <div className="space-y-2">
              {thread.messages.map((m: any, i: number) => (
                <div key={i} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${m.is_staff ? 'bg-white border border-slate-200 text-slate-900 rounded-bl-md' : 'ml-auto bg-sky-500 text-white rounded-br-md'}`}>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={`text-[10px] mt-1 ${m.is_staff ? 'text-slate-400' : 'text-sky-100'}`}>{m.is_staff ? 'Équipe XAFEARN' : 'Toi'} · {ago(m.created_at)}</p>
                </div>
              ))}
            </div>
            {thread.ticket.status !== 'closed' ? (
              <div className="space-y-2 pt-2">
                <textarea className={input} rows={3} maxLength={2000} placeholder="Ta réponse…" value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={close} className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">Clôturer</button>
                  <button onClick={send} disabled={busy || reply.trim().length < 2} className="py-3 rounded-xl bg-sky-500 text-white font-bold text-sm disabled:opacity-50">Envoyer</button>
                </div>
              </div>
            ) : (
              <p className="text-center text-xs text-slate-400 py-4">Demande clôturée. Écris un message ci-dessous pour la rouvrir.</p>
            )}
            {thread.ticket.status === 'closed' && (
              <div className="space-y-2">
                <textarea className={input} rows={3} maxLength={2000} placeholder="Rouvrir avec un message…" value={reply} onChange={(e) => setReply(e.target.value)} />
                <button onClick={send} disabled={busy || reply.trim().length < 2} className="w-full py-3 rounded-xl bg-sky-500 text-white font-bold text-sm disabled:opacity-50">Rouvrir la demande</button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
