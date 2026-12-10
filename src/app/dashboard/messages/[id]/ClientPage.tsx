'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { uploadVideoToCloudinary } from '@/lib/cloudinary'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏']
const EXPIRY = [
  { label: 'Désactivé', seconds: null as number | null },
  { label: '1 heure', seconds: 3600 },
  { label: '24 heures', seconds: 86400 },
  { label: '7 jours', seconds: 604800 },
  { label: '30 jours', seconds: 2592000 },
]
const EDIT_WINDOW_MS = 15 * 60 * 1000
const MAX_FILE = 20 * 1024 * 1024

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export default function ChatClient() {
  const supabase = createClient()
  const router = useRouter()
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const channelRef = useRef<any>(null)
  const typingTimer = useRef<any>(null)
  const pressTimer = useRef<any>(null)
  const recordTimer = useRef<any>(null)

  const [convId, setConvId] = useState<string | null>(null)
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [conv, setConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [replyTo, setReplyTo] = useState<any>(null)
  const [editing, setEditing] = useState<any>(null)
  const [selected, setSelected] = useState<any>(null)
  const [showExpiry, setShowExpiry] = useState(false)
  const [showAttach, setShowAttach] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordSecs, setRecordSecs] = useState(0)
  const [typingFrom, setTypingFrom] = useState<string | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null)

  const flash = (t: string, ok = true) => { setToast({ t, ok }); setTimeout(() => setToast(null), 3000) }

  // Identifiant de la conversation : dans le hash (#uuid)
  useEffect(() => {
    const read = () => setConvId(window.location.hash.replace('#', '').trim() || null)
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  // Lien signé pour un fichier privé (1 h), mis en cache
  const mediaUrl = useCallback(async (path: string) => {
    if (!path || path.startsWith('https://')) return path
    const { data } = await supabase.storage.from('chat-media').createSignedUrl(path, 3600)
    if (data?.signedUrl) setUrls((u) => ({ ...u, [path]: data.signedUrl }))
    return data?.signedUrl || ''
  }, [supabase])

  const loadMessages = useCallback(async (id: string) => {
    const { data } = await supabase.from('messages').select('*, sender:sender_id(full_name)')
      .eq('conversation_id', id).order('created_at', { ascending: true }).limit(200)
    const now = Date.now()
    setMessages((data || []).filter((m: any) => !m.expires_at || new Date(m.expires_at).getTime() > now))
  }, [supabase])

  const [readers, setReaders] = useState<any[]>([])
  // Vérification régulière : nouveaux messages et lectures se mettent à jour même si le temps réel s'interrompt
  useEffect(() => {
    if (!convId) return
    const refresh = () => {
      void loadMessages(convId)
      supabase.rpc('conversation_read_status', { p_conv: convId }).then(({ data }: any) => {
        if (data?.success) setReaders(data.readers || [])
      })
    }
    refresh()
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh() }, 6000)
    return () => clearInterval(timer)
  }, [convId, loadMessages, supabase])

  const markRead = useCallback((id: string) => { void supabase.rpc('mark_conversation_read', { p_conv: id }) }, [supabase])

  useEffect(() => {
    if (!convId) { setLoading(false); return }
    let alive = true
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      setUserId(session.user.id)
      const { data: c } = await supabase.from('conversations')
        .select('*, user1:user1_id(id, full_name), user2:user2_id(id, full_name)').eq('id', convId).maybeSingle()
      if (!alive) return
      if (!c) { setLoading(false); return }
      setConv(c)
      await loadMessages(convId)
      markRead(convId)
      setLoading(false)

      channelRef.current = supabase.channel(`chat-${convId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, () => {
          void loadMessages(convId); markRead(convId)
        })
        .on('broadcast', { event: 'typing' }, (p: any) => {
          if (p.payload?.user !== session.user.id) {
            setTypingFrom(p.payload?.name || 'Quelqu\'un')
            clearTimeout(typingTimer.current)
            typingTimer.current = setTimeout(() => setTypingFrom(null), 3000)
          }
        })
        .subscribe()
    })()
    return () => {
      alive = false
      if (channelRef.current) supabase.removeChannel(channelRef.current)
    }
  }, [convId, supabase, router, loadMessages, markRead])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length])

  // Charge les liens des fichiers visibles
  useEffect(() => {
    messages.forEach((m) => {
      if (m.media_url && !m.deleted_at && !urls[m.media_url] && /^[0-9a-f-]{36}\//.test(m.media_url)) {
        void mediaUrl(m.media_url).then((u) => { if (u) setUrls((prev) => ({ ...prev, [m.media_url]: u })) })
      }
    })
  }, [messages, mediaUrl, urls])

  const other = conv ? (conv.user1_id === userId ? conv.user2 : conv.user1) : null
  const title = conv?.is_group ? (conv.group_name || 'Groupe') : (other?.full_name || 'Conversation')

  const sendTyping = () => {
    channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user: userId, name: 'Quelqu\'un' } })
  }

  const insertMessage = async (row: any) => {
    const { error } = await supabase.from('messages').insert({ conversation_id: convId, sender_id: userId, ...row })
    if (error) throw new Error(error.message)
    if (convId) void loadMessages(convId)
  }

  const sendText = async () => {
    const v = text.trim()
    if (!v || sending || !convId) return
    setSending(true)
    try {
      if (editing) {
        const { data, error } = await supabase.rpc('edit_message', { p_id: editing.id, p_content: v })
        if (error || !data?.success) throw new Error(data?.error || error?.message)
        setEditing(null)
      } else {
        await insertMessage({ content: v, message_type: 'text', reply_to_id: replyTo?.id || null })
        setReplyTo(null)
      }
      setText('')
    } catch (e: any) {
      flash(e.message || 'Envoi impossible', false)
    } finally { setSending(false) }
  }

  const uploadFile = async (file: File, kind: 'image' | 'audio' | 'file' | 'video') => {
    if (!convId) return
    if (kind === 'video') {
      if (file.size > 100 * 1024 * 1024) return flash('Vidéo trop lourde (100 Mo maximum).', false)
      setSending(true)
      try {
        const url = await uploadVideoToCloudinary(file, 'xafearn/messages')
        await insertMessage({ content: null, message_type: 'video', media_url: url, reply_to_id: replyTo?.id || null })
        setReplyTo(null)
      } catch (e: any) {
        flash(e.message || 'Envoi de la vidéo impossible', false)
      } finally { setSending(false) }
      return
    }
    if (file.size > MAX_FILE) return flash('Fichier trop lourd (20 Mo maximum).', false)
    setSending(true)
    try {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
      const path = `${convId}/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('chat-media').upload(path, file, { contentType: file.type || undefined })
      if (upErr) throw new Error('Envoi du fichier impossible : ' + upErr.message)
      await insertMessage({
        content: kind === 'file' ? file.name : null, message_type: kind, media_url: path, reply_to_id: replyTo?.id || null,
      })
      setReplyTo(null)
    } catch (e: any) {
      flash(e.message || 'Envoi impossible', false)
    } finally { setSending(false) }
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : ''
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunksRef.current = []
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const type = rec.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type })
        if (blob.size > 0) {
          const file = new File([blob], `vocal.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type })
          await uploadFile(file, 'audio')
        }
      }
      rec.start()
      recorderRef.current = rec
      setRecording(true); setRecordSecs(0)
      recordTimer.current = setInterval(() => setRecordSecs((s) => s + 1), 1000)
    } catch {
      flash('Micro refusé. Active-le dans Paramètres du téléphone > Applications > XAFEARN > Autorisations.', false)
    }
  }

  const stopRecording = () => {
    const rec = recorderRef.current
    if (!rec) return
    clearInterval(recordTimer.current)
    rec.stop()
    setRecording(false)
  }

  const react = async (m: any, emoji: string) => {
    const { error } = await supabase.rpc('react_message', { p_id: m.id, p_emoji: emoji })
    if (error) flash(error.message, false)
    setSelected(null)
    if (convId) void loadMessages(convId)
  }

  const removeMessage = async (m: any) => {
    if (!confirm('Supprimer ce message pour tout le monde ?')) return
    const { data, error } = await supabase.rpc('delete_message', { p_id: m.id })
    if (error || !data?.success) flash(data?.error || error?.message || 'Suppression impossible', false)
    setSelected(null)
    if (convId) void loadMessages(convId)
  }

  const reportMessage = async (m: any) => {
    const reason = prompt('Pourquoi signales-tu ce message ? (spam, arnaque, contenu illégal, harcèlement…)') || ''
    if (reason.trim().length < 3) return
    const { data, error } = await supabase.rpc('report_message', { p_id: m.id, p_reason: reason })
    flash(data?.success ? 'Merci, le message a été signalé à l\'équipe.' : (data?.error || error?.message || 'Signalement impossible'), !!data?.success)
    setSelected(null)
  }

  const setExpiry = async (seconds: number | null) => {
    const { data, error } = await supabase.rpc('set_disappearing', { p_conv: convId, p_seconds: seconds })
    if (error || !data?.success) return flash(data?.error || error?.message || 'Réglage impossible', false)
    setShowExpiry(false)
    flash(seconds ? 'Les nouveaux messages disparaîtront automatiquement.' : 'Messages éphémères désactivés.')
    const { data: c } = await supabase.from('conversations').select('*, user1:user1_id(id, full_name), user2:user2_id(id, full_name)').eq('id', convId).maybeSingle()
    if (c) setConv(c)
  }

  const canEdit = (m: any) => m.sender_id === userId && m.message_type === 'text' && !m.deleted_at
    && (Date.now() - new Date(m.created_at).getTime()) < EDIT_WINDOW_MS

  const renderBody = (m: any) => {
    if (m.deleted_at) return <p className="italic text-[13px] opacity-70">Message supprimé</p>
    const url = urls[m.media_url] || (m.media_url?.startsWith('https://') ? m.media_url : '')
    if (m.message_type === 'image') return url ? <img src={url} alt="" className="rounded-xl max-h-72 object-cover" /> : <p className="text-xs opacity-70">Chargement…</p>
    if (m.message_type === 'video') return url ? <video controls playsInline preload="metadata" src={url} className="rounded-xl max-h-72 w-full bg-black" /> : <p className="text-xs opacity-70">Chargement…</p>
    if (m.message_type === 'audio') return url ? <audio controls src={url} className="max-w-full" /> : <p className="text-xs opacity-70">Chargement…</p>
    if (m.message_type === 'file') return <a href={url || '#'} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 underline text-[13px]">📎 {m.content || 'Fichier'}</a>
    return <p className="whitespace-pre-wrap break-words text-[14.5px] leading-snug">{m.content}{m.edited_at && <span className="text-[10px] opacity-60 ml-1">(modifié)</span>}</p>
  }

  if (loading) return <div className="min-h-dvh flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!convId || !conv) return (
    <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <p className="text-slate-700 font-bold">Conversation introuvable</p>
      <button onClick={() => router.push('/dashboard/messages')} className="mt-4 px-5 py-2.5 bg-sky-500 text-white font-bold rounded-xl">Retour aux messages</button>
    </div>
  )

  const expiryLabel = EXPIRY.find((x) => x.seconds === (conv.disappear_seconds ?? null))?.label || 'Désactivé'

  return (
    <div className="flex flex-col h-dvh bg-slate-100">
      {toast && <div className={`fixed top-3 left-1/2 -translate-x-1/2 z-[300] px-4 py-2 rounded-full text-xs font-bold shadow-lg max-w-[90%] text-center ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>{toast.t}</div>}

      <header className="bg-white border-b border-slate-200 px-3 py-3 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <button onClick={() => router.push('/dashboard/messages')} aria-label="Retour" className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">←</button>
        <div className="flex-1 min-w-0">
          {conv?.is_group ? (
            <button onClick={() => router.push(`/dashboard/messages/${convId}/groupe`)} className="font-black text-slate-900 truncate text-left w-full">{title}</button>
          ) : (
            <p className="font-black text-slate-900 truncate">{title}</p>
          )}
          <p className="text-[11px] text-slate-500 truncate">{typingFrom ? `${typingFrom} écrit…` : conv.is_group ? 'Groupe' : `Éphémère : ${expiryLabel}`}</p>
        </div>
        <button onClick={() => setShowExpiry(true)} aria-label="Durée des messages" className="px-2.5 py-2 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">⏱ {expiryLabel}</button>
      </header>

      <main className="flex-1 overflow-y-auto px-3 py-4 space-y-2">
        {messages.length === 0 && <p className="text-center text-sm text-slate-500 py-10">Dis bonjour 👋</p>}
        {messages.map((m) => {
          const mine = m.sender_id === userId
          const reply = m.reply_to_id ? messages.find((x) => x.id === m.reply_to_id) : null
          const reacts = Object.entries(m.reactions || {}) as [string, string[]][]
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div
                onTouchStart={() => { pressTimer.current = setTimeout(() => setSelected(m), 450) }}
                onTouchEnd={() => clearTimeout(pressTimer.current)}
                onTouchMove={() => clearTimeout(pressTimer.current)}
                onContextMenu={(e) => { e.preventDefault(); setSelected(m) }}
                className={`max-w-[78%] rounded-2xl px-3.5 py-2 shadow-sm ${mine ? 'bg-sky-500 text-white rounded-br-md' : 'bg-white text-slate-900 rounded-bl-md'}`}
              >
                {!mine && conv.is_group && <p className="text-[11px] font-bold text-sky-600 mb-0.5">{m.sender?.full_name || 'Membre'}</p>}
                {reply && <div className={`text-[11px] rounded-lg px-2 py-1 mb-1 truncate ${mine ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`}>{reply.content || '📎 Pièce jointe'}</div>}
                {renderBody(m)}
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="flex gap-1 flex-wrap">{reacts.map(([e, u]) => <span key={e} className="text-[11px] bg-black/10 rounded-full px-1.5">{e} {u.length}</span>)}</span>
                  <span className={`text-[10px] ${mine ? 'text-sky-100' : 'text-slate-400'}`}>{fmtTime(m.created_at)}{mine ? ' ✓' : ''}</span>
                </div>
              </div>
            </div>
          )
        })}
        {(() => {
          const last = [...messages].reverse().find((x: any) => x.sender_id === userId)
          if (!last) return null
          const seen = readers.filter((r: any) => r.read_at && new Date(r.read_at) >= new Date(last.created_at))
          const label = conv?.is_group
            ? (seen.length ? `Vu par ${seen.length} membre${seen.length > 1 ? 's' : ''}` : 'Envoyé')
            : (seen.length ? 'Vu' : 'Envoyé')
          return <p className="text-right text-[11px] text-slate-500 pr-1">{label}</p>
        })()}
        <div ref={bottomRef} />
      </main>

      {(replyTo || editing) && (
        <div className="bg-white border-t border-slate-200 px-4 py-2 flex items-center gap-3">
          <div className="flex-1 min-w-0 text-xs">
            <p className="font-bold text-sky-600">{editing ? 'Modifier le message' : 'Répondre à'}</p>
            <p className="truncate text-slate-600">{(editing || replyTo).content || '📎 Pièce jointe'}</p>
          </div>
          <button onClick={() => { setReplyTo(null); setEditing(null); setText('') }} className="text-slate-500 text-lg">✕</button>
        </div>
      )}

      {showAttach && (
        <div className="bg-white border-t border-slate-200 px-4 py-3 grid grid-cols-3 gap-2 text-center text-xs font-bold text-slate-700">
          <button onClick={() => { setShowAttach(false); photoRef.current?.click() }} className="py-3 bg-slate-100 rounded-xl">📷 Photo</button>
          <button onClick={() => { setShowAttach(false); fileRef.current?.click() }} className="py-3 bg-slate-100 rounded-xl">📎 Fichier</button>
          <button onClick={() => { setShowAttach(false); void startRecording() }} className="py-3 bg-slate-100 rounded-xl">🎤 Vocal</button>
        </div>
      )}

      <footer className="bg-white border-t border-slate-200 px-3 py-2.5 flex items-end gap-2" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.6rem)' }}>
        {recording ? (
          <>
            <div className="flex-1 flex items-center gap-2 text-rose-600 font-bold text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" /> Enregistrement {Math.floor(recordSecs / 60)}:{String(recordSecs % 60).padStart(2, '0')}
            </div>
            <button onClick={stopRecording} className="px-4 py-2.5 bg-rose-500 text-white font-bold rounded-full text-sm">Envoyer</button>
          </>
        ) : (
          <>
            <button onClick={() => setShowAttach((v) => !v)} aria-label="Joindre" className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 text-xl flex items-center justify-center">＋</button>
            <textarea
              value={text}
              onChange={(e) => { setText(e.target.value); sendTyping() }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendText() } }}
              rows={1} maxLength={2000} placeholder="Message…"
              className="flex-1 max-h-32 p-2.5 bg-slate-100 rounded-2xl text-sm outline-none resize-none"
            />
            {text.trim() ? (
              <button onClick={sendText} disabled={sending} className="w-10 h-10 rounded-full bg-sky-500 text-white font-bold disabled:opacity-50">{editing ? '✓' : '➤'}</button>
            ) : (
              <button onClick={() => setShowAttach(true)} aria-label="Vocal ou pièce jointe" className="w-10 h-10 rounded-full bg-slate-100 text-slate-700">🎤</button>
            )}
          </>
        )}
        <input ref={photoRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f, f.type.startsWith('video/') ? 'video' : 'image'); e.target.value = '' }} />
        <input ref={fileRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f, f.type.startsWith('audio/') ? 'audio' : 'file'); e.target.value = '' }} />
      </footer>

      {selected && (
        <div className="fixed inset-0 z-[200] bg-slate-950/50 flex items-end" onClick={() => setSelected(null)}>
          <div className="w-full bg-white rounded-t-3xl p-4 space-y-2" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-around py-2">{EMOJIS.map((e) => <button key={e} onClick={() => react(selected, e)} className="text-2xl active:scale-90">{e}</button>)}</div>
            <button onClick={() => { setReplyTo(selected); setSelected(null) }} className="w-full py-3 bg-slate-100 rounded-xl text-sm font-bold text-slate-800">↩︎ Répondre</button>
            {canEdit(selected) && <button onClick={() => { setEditing(selected); setText(selected.content || ''); setSelected(null) }} className="w-full py-3 bg-slate-100 rounded-xl text-sm font-bold text-slate-800">✏️ Modifier (15 min)</button>}
            {selected.sender_id === userId && !selected.deleted_at && <button onClick={() => removeMessage(selected)} className="w-full py-3 bg-rose-50 rounded-xl text-sm font-bold text-rose-600">🗑 Supprimer pour tous</button>}
            {selected.sender_id !== userId && <button onClick={() => reportMessage(selected)} className="w-full py-3 bg-amber-50 rounded-xl text-sm font-bold text-amber-700">🚩 Signaler</button>}
          </div>
        </div>
      )}

      {showExpiry && (
        <div className="fixed inset-0 z-[200] bg-slate-950/50 flex items-end sm:items-center justify-center" onClick={() => setShowExpiry(false)}>
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-2" onClick={(e) => e.stopPropagation()}>
            <p className="font-black text-slate-900">Messages éphémères</p>
            <p className="text-[11px] text-slate-500 leading-relaxed">Les nouveaux messages disparaissent après la durée choisie, pour les deux personnes. Les messages déjà envoyés ne sont pas affectés.</p>
            {EXPIRY.map((o) => (
              <button key={o.label} onClick={() => setExpiry(o.seconds)} className={`w-full py-3 rounded-xl text-sm font-bold ${(conv.disappear_seconds ?? null) === o.seconds ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-800'}`}>{o.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
