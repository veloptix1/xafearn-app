'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink } from '@/lib/share'
import { downloadImage, downloadVideo } from '@/lib/watermark'
import { IconHeart, IconComment, IconShare, IconDownload, IconCoin, IconVolume, IconVolumeOff, IconBack, IconClose, IconSend, IconTrash } from '@/components/Icons'

type Item = {
  id: string; user_id: string; content_type: string; text_content: string | null; image_url: string | null
  category: string; created_at: string; likes_count: number; comments_count: number
  total_coins_received: number; author: string; liked: boolean
}
type Comment = { id: string; user_id: string; content: string; created_at: string; author: string }

const PAGE = 10
const NEAR = 2
const CATEGORY: Record<string, { label: string; dot: string }> = {
  offre: { label: 'Offre', dot: 'bg-amber-400' },
  besoin: { label: 'Besoin', dot: 'bg-sky-400' },
  partenariat: { label: 'Partenariat', dot: 'bg-emerald-400' },
  conseil: { label: 'Conseil', dot: 'bg-violet-400' },
  actu: { label: 'Actualité', dot: 'bg-white' },
}
const isVideo = (it: Item) => it.content_type === 'video'
const isImage = (it: Item) => it.content_type === 'image'
const fileName = (it: Item, ext: string) => `XAFEARN-${(it.author || 'membre').replace(/\s+/g, '-')}-${it.id.slice(0, 8)}.${ext}`
const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'à l\'instant'
  if (m < 60) return `il y a ${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `il y a ${h} h`
  return new Date(iso).toLocaleDateString('fr-FR')
}

export default function FilPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [closed, setClosed] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [errMsg, setErrMsg] = useState('')
  const [active, setActive] = useState(0)
  const [sound, setSound] = useState(true)
  const [me, setMe] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [dl, setDl] = useState<{ id: string; p: number } | null>(null)
  const [gifting, setGifting] = useState<Record<string, boolean>>({})
  const [burst, setBurst] = useState<{ id: string; n: number } | null>(null)
  const [openPost, setOpenPost] = useState<Item | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [jumped, setJumped] = useState(false)
  const seen = useRef<Set<string>>(new Set())
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({})
  const itemRefs = useRef<Record<string, HTMLElement | null>>({})
  const feedRef = useRef<HTMLDivElement>(null)

  const flash = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(null), 2600) }, [])

  const loadPage = useCallback(async (cursor?: Item) => {
    if (fetching) return
    setFetching(true)
    setErrMsg('')
    const args = cursor ? { p_before: cursor.created_at, p_before_id: cursor.id, p_limit: PAGE } : { p_limit: PAGE }
    let res: any = null
    let lastErr = ''
    for (let attempt = 0; attempt < 3 && !res?.success; attempt++) {
      const { data, error } = await supabase.rpc('feed_page', args)
      if (error) lastErr = error.message
      else if (data && data.success === false) lastErr = data.error || 'Réponse refusée'
      res = error ? { success: false } : data
      if (!res?.success) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
    }
    setFetching(false)
    if (!res?.success) { setErrMsg(lastErr || 'Erreur inconnue'); return }
    const fresh: Item[] = (res.items || []).filter((it: Item) => !seen.current.has(it.id))
    fresh.forEach((it) => seen.current.add(it.id))
    setItems((prev) => [...prev, ...fresh])
    if ((res.items || []).length < PAGE) setHasMore(false)
  }, [supabase, fetching])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      setMe(session.user.id)
      const { data: cfg } = await supabase.rpc('get_network_config')
      if (cfg && cfg.enabled === false) setClosed(true)
      await loadPage()
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Publication visible = la seule dont la vidéo joue
  useEffect(() => {
    const root = feedRef.current
    if (!root) return
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.6) {
          const id = (e.target as HTMLElement).dataset.id
          const idx = items.findIndex((x) => x.id === id)
          if (idx >= 0) setActive(idx)
        }
      })
    }, { root, threshold: [0.6] })
    Object.values(itemRefs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [items])

  useEffect(() => {
    items.forEach((it, i) => {
      const v = videoRefs.current[it.id]
      if (!v) return
      if (i === active && !openPost) { v.muted = !sound; v.play().catch(() => {}) }
      else v.pause()
    })
  }, [active, sound, items, openPost])

  // Ouverture depuis un lien (/fil#id) : on se place sur la publication
  useEffect(() => {
    if (jumped || !items.length) return
    const target = window.location.hash.replace('#', '')
    if (!target) { setJumped(true); return }
    const el = itemRefs.current[target]
    if (el) { el.scrollIntoView({ behavior: 'auto' }); setJumped(true) }
    else if (!hasMore) setJumped(true)
    else if (!fetching) loadPage(items[items.length - 1])
  }, [items, jumped, hasMore, fetching, loadPage])

  useEffect(() => {
    if (hasMore && !fetching && items.length && active >= items.length - 3) loadPage(items[items.length - 1])
  }, [active, items, hasMore, fetching, loadPage])

  const like = async (it: Item) => {
    const was = it.liked
    setItems((p) => p.map((x) => x.id === it.id ? { ...x, liked: !was, likes_count: x.likes_count + (was ? -1 : 1) } : x))
    const { data, error } = await supabase.rpc('toggle_like', { p_post: it.id })
    if (error || !data?.success) {
      setItems((p) => p.map((x) => x.id === it.id ? { ...x, liked: was, likes_count: it.likes_count } : x))
      return flash('J\'aime impossible pour le moment')
    }
    setItems((p) => p.map((x) => x.id === it.id ? { ...x, liked: data.liked, likes_count: data.likes_count } : x))
  }

  const gift = async (it: Item) => {
    if (gifting[it.id]) return
    if (it.user_id === me) return flash('Tu ne peux pas t\'offrir un jeton')
    setGifting((g) => ({ ...g, [it.id]: true }))
    const { data, error } = await supabase.rpc('gift_post', { p_post: it.id, p_amount: 1 })
    setGifting((g) => ({ ...g, [it.id]: false }))
    if (error || !data?.success) return flash(data?.error || 'Envoi impossible pour le moment')
    setItems((p) => p.map((x) => x.id === it.id ? { ...x, total_coins_received: x.total_coins_received + 1 } : x))
    setBurst({ id: it.id, n: Date.now() })
    setTimeout(() => setBurst((b) => (b && b.id === it.id ? null : b)), 900)
  }

  const share = async (it: Item) => {
    const r = await shareLink(`Publication de ${it.author} sur XAFEARN.\nOuvre-la directement dans l'application.`, `${SITE_URL}/fil#${it.id}`)
    if (r === 'copied') flash('Lien copié')
  }

  const download = async (it: Item) => {
    if (dl) return
    try {
      if (isImage(it) && it.image_url) {
        setDl({ id: it.id, p: 0.5 })
        await downloadImage(it.image_url, fileName(it, 'jpg'))
        flash('Image téléchargée')
      } else if (isVideo(it) && it.image_url) {
        setDl({ id: it.id, p: 0 })
        await downloadVideo(it.image_url, fileName(it, 'webm'), (p) => setDl({ id: it.id, p }))
        flash('Vidéo téléchargée')
      } else {
        flash('Rien à télécharger ici')
      }
    } catch {
      if (it.image_url) {
        const a = document.createElement('a')
        a.href = it.image_url
        a.download = fileName(it, isVideo(it) ? 'mp4' : 'jpg')
        a.click()
        flash('Téléchargement lancé')
      } else flash('Téléchargement impossible pour le moment')
    } finally {
      setDl(null)
    }
  }

  // ─── Commentaires ───
  const openComments = async (it: Item) => {
    setOpenPost(it)
    setComments([])
    setDraft('')
    setCommentsLoading(true)
    const { data, error } = await supabase
      .from('post_comments')
      .select('id, user_id, content, created_at, profiles(full_name)')
      .eq('post_id', it.id)
      .order('created_at', { ascending: false })
      .limit(50)
    setCommentsLoading(false)
    if (error) return flash('Commentaires indisponibles pour le moment')
    setComments((data || []).map((c: any) => ({
      id: c.id, user_id: c.user_id, content: c.content, created_at: c.created_at,
      author: c.profiles?.full_name || 'Membre',
    })))
  }

  const sendComment = async () => {
    const text = draft.trim()
    if (!openPost || !text || sending) return
    if (text.length > 500) return flash('Commentaire trop long (500 caractères maximum)')
    setSending(true)
    const { data, error } = await supabase
      .from('post_comments')
      .insert({ post_id: openPost.id, user_id: me, content: text })
      .select('id, user_id, content, created_at')
      .single()
    setSending(false)
    if (error || !data) return flash('Commentaire non envoyé, réessaie')
    const me_name = (await supabase.from('profiles').select('full_name').eq('id', me).single()).data?.full_name || 'Moi'
    const c: Comment = { id: data.id, user_id: data.user_id, content: data.content, created_at: data.created_at, author: me_name }
    setComments((p) => [c, ...p])
    setDraft('')
    setItems((p) => p.map((x) => x.id === openPost.id ? { ...x, comments_count: x.comments_count + 1 } : x))
    setOpenPost((p) => p && p.id === openPost.id ? { ...p, comments_count: p.comments_count + 1 } : p)
  }

  const deleteComment = async (c: Comment) => {
    if (!openPost) return
    const { error } = await supabase.from('post_comments').delete().eq('id', c.id)
    if (error) return flash('Suppression impossible')
    setComments((p) => p.filter((x) => x.id !== c.id))
    setItems((p) => p.map((x) => x.id === openPost.id ? { ...x, comments_count: Math.max(0, x.comments_count - 1) } : x))
    setOpenPost((p) => p && p.id === openPost.id ? { ...p, comments_count: Math.max(0, p.comments_count - 1) } : p)
  }

  if (loading) {
    return <div className="fixed inset-0 bg-[#05060A] flex items-center justify-center"><div className="w-9 h-9 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" /></div>
  }

  if (closed) {
    return (
      <main className="fixed inset-0 bg-[#05060A] text-white flex flex-col items-center justify-center p-8 text-center gap-4">
        <img src="/logo.png" alt="XAFEARN" className="h-9" />
        <p className="text-lg font-black">Le fil est temporairement fermé</p>
        <button onClick={() => router.push('/dashboard/reseau')} className="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 font-bold">Retour au réseau</button>
      </main>
    )
  }

  const nearby = (i: number) => Math.abs(i - active) <= NEAR

  return (
    <main className="fixed inset-0 bg-[#05060A] text-white overflow-hidden">
      {/* En-tête : retour, marque, son */}
      <header className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 pb-3 bg-gradient-to-b from-black/80 to-transparent" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <button onClick={() => router.push('/dashboard/reseau')} aria-label="Retour" className="w-10 h-10 rounded-full bg-white/10 backdrop-blur flex items-center justify-center active:scale-95 transition">
          <IconBack size={20} />
        </button>
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-7 w-7 rounded-xl" />
          <span className="font-black tracking-wide text-sm"><span className="text-white">XAF</span><span className="text-sky-400">EARN</span></span>
        </div>
        <button onClick={() => setSound((s) => !s)} aria-label="Son" className="w-10 h-10 rounded-full bg-white/10 backdrop-blur flex items-center justify-center active:scale-95 transition">
          {sound ? <IconVolume size={20} /> : <IconVolumeOff size={20} />}
        </button>
      </header>

      {/* Fil : une publication par écran */}
      <div ref={feedRef} className="h-full w-full overflow-y-auto snap-y snap-mandatory overscroll-contain" style={{ scrollbarWidth: 'none' }}>
        {items.map((it, i) => {
          const cat = CATEGORY[it.category] || CATEGORY.actu
          const near = nearby(i)
          return (
            <section key={it.id} data-id={it.id} ref={(el) => { itemRefs.current[it.id] = el }} className="relative h-full w-full snap-start snap-always bg-[#05060A] overflow-hidden">
              {near && isVideo(it) && it.image_url && (
                <video
                  ref={(el) => { videoRefs.current[it.id] = el }}
                  src={`${it.image_url}#t=0.1`}
                  className="absolute inset-0 h-full w-full object-contain bg-black"
                  loop playsInline preload={i === active ? 'auto' : 'metadata'} muted={!sound}
                  onClick={() => setSound((s) => !s)}
                />
              )}
              {near && isImage(it) && it.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.image_url} alt="" className="absolute inset-0 h-full w-full object-contain bg-black" loading={i === active ? 'eager' : 'lazy'} />
              )}
              {(!isVideo(it) && !isImage(it)) && (
                <div className="absolute inset-0 flex items-center justify-center px-10 text-center bg-gradient-to-br from-sky-900 via-indigo-950 to-[#05060A]">
                  <p className="text-xl font-black leading-snug">{it.text_content}</p>
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />

              {/* Auteur, catégorie, texte */}
              <div className="absolute left-4 right-24 bottom-6 z-10 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center font-black ring-2 ring-white/30">{(it.author || '?').charAt(0).toUpperCase()}</span>
                  <div className="min-w-0">
                    <p className="font-black text-sm truncate">@{it.author}</p>
                    <p className="text-[11px] text-white/60">{ago(it.created_at)}</p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1.5 text-[10px] font-black bg-white/15 backdrop-blur rounded-full px-2.5 py-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />{cat.label}
                  </span>
                </div>
                {(isVideo(it) || isImage(it)) && it.text_content && <p className="text-sm leading-snug line-clamp-3">{it.text_content}</p>}
              </div>

              {/* Actions */}
              <div className="absolute right-3 bottom-8 z-20 flex flex-col items-center gap-4">
                <button onClick={() => like(it)} aria-label="J'aime" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className={`w-12 h-12 rounded-full flex items-center justify-center backdrop-blur ${it.liked ? 'bg-sky-500 text-white' : 'bg-white/15 text-white'}`}>
                    <IconHeart size={22} filled={it.liked} />
                  </span>
                  <span className="text-[11px] font-black">{it.likes_count}</span>
                </button>

                <div className="relative">
                  <button onClick={() => gift(it)} disabled={!!gifting[it.id]} aria-label="Offrir un jeton" className="flex flex-col items-center gap-1 active:scale-90 transition disabled:opacity-60">
                    <span className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-900 flex items-center justify-center shadow-lg shadow-amber-500/30">
                      <IconCoin size={22} />
                    </span>
                    <span className="text-[11px] font-black text-amber-300">{it.total_coins_received}</span>
                  </button>
                  {burst?.id === it.id && <span key={burst.n} className="absolute -top-7 left-1/2 -translate-x-1/2 text-amber-300 font-black text-xs whitespace-nowrap">+1 jeton</span>}
                </div>

                <button onClick={() => openComments(it)} aria-label="Commentaires" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className="w-12 h-12 rounded-full bg-white/15 backdrop-blur flex items-center justify-center"><IconComment size={22} /></span>
                  <span className="text-[11px] font-black">{it.comments_count}</span>
                </button>

                <button onClick={() => share(it)} aria-label="Partager" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className="w-12 h-12 rounded-full bg-white/15 backdrop-blur flex items-center justify-center"><IconShare size={22} /></span>
                  <span className="text-[11px] font-black">Partager</span>
                </button>

                <button onClick={() => download(it)} disabled={!!dl} aria-label="Télécharger" className="flex flex-col items-center gap-1 active:scale-90 transition disabled:opacity-60">
                  <span className="w-12 h-12 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/30"><IconDownload size={22} /></span>
                  <span className="text-[11px] font-black">Télécharger</span>
                </button>
              </div>

              {/* Marque */}
              <div className="absolute left-4 top-20 z-10 text-[10px] font-black tracking-widest text-white/70 flex items-center gap-1.5">
                <img src="/logo.png" alt="" className="h-3.5 w-3.5 rounded-sm" />XAFEARN
              </div>

              {dl?.id === it.id && (
                <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 z-40 bg-black/85 backdrop-blur rounded-3xl p-5 text-center space-y-3">
                  <p className="text-sm font-black">Préparation avec le logo XAFEARN</p>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-sky-400 to-amber-400 transition-all" style={{ width: `${Math.round(dl.p * 100)}%` }} />
                  </div>
                  <p className="text-[11px] text-white/60">{Math.round(dl.p * 100)} %</p>
                </div>
              )}
            </section>
          )
        })}

        <section className="h-full w-full snap-start flex flex-col items-center justify-center gap-3 text-center px-8 bg-[#05060A]">
          {fetching && <div className="w-8 h-8 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" />}
          {!fetching && errMsg && (
            <>
              <p className="font-black">Impossible de charger la suite</p>
              <p className="text-[11px] text-rose-300 max-w-xs break-words">{errMsg}</p>
              <button onClick={() => loadPage(items[items.length - 1])} className="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 font-bold">Réessayer</button>
            </>
          )}
          {!fetching && !errMsg && !hasMore && (
            <>
              <img src="/logo.png" alt="XAFEARN" className="h-9 opacity-80" />
              <p className="font-black">Tu as tout vu pour le moment</p>
              <p className="text-xs text-white/50">Publie à ton tour pour alimenter le fil.</p>
            </>
          )}
        </section>
      </div>

      {/* Feuille de commentaires */}
      {openPost && (
        <div className="fixed inset-0 z-[250] flex items-end bg-black/50" onClick={() => setOpenPost(null)}>
          <div className="w-full max-h-[78dvh] flex flex-col bg-[#0B0D14] text-white rounded-t-3xl shadow-2xl" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/10">
              <p className="font-black">Commentaires <span className="text-white/50 font-bold">({openPost.comments_count})</span></p>
              <button onClick={() => setOpenPost(null)} aria-label="Fermer" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center"><IconClose size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4 min-h-[180px]">
              {commentsLoading && <div className="w-7 h-7 mx-auto border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" />}
              {!commentsLoading && comments.length === 0 && <p className="text-center text-sm text-white/50 py-8">Sois le premier à commenter.</p>}
              {comments.map((c) => (
                <div key={c.id} className="flex gap-3">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center font-black text-sm">{c.author.charAt(0).toUpperCase()}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-black truncate">{c.author}<span className="ml-2 font-normal text-white/40">{ago(c.created_at)}</span></p>
                      {c.user_id === me && (
                        <button onClick={() => deleteComment(c)} aria-label="Supprimer mon commentaire" className="text-white/40 hover:text-rose-400"><IconTrash size={15} /></button>
                      )}
                    </div>
                    <p className="text-sm text-white/90 whitespace-pre-wrap break-words mt-0.5">{c.content}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-4 pt-3 flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={500}
                rows={1}
                placeholder="Ajouter un commentaire"
                className="flex-1 max-h-28 px-4 py-3 rounded-2xl bg-white/10 text-sm outline-none focus:ring-2 focus:ring-sky-500 resize-none"
              />
              <button onClick={sendComment} disabled={!draft.trim() || sending} aria-label="Envoyer" className="w-11 h-11 shrink-0 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center disabled:opacity-40 active:scale-95 transition">
                <IconSend size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="fixed left-1/2 -translate-x-1/2 bottom-8 z-[300] bg-white text-slate-900 text-xs font-black px-4 py-2.5 rounded-full shadow-xl max-w-[88%] text-center">{toast}</div>}
    </main>
  )
}
