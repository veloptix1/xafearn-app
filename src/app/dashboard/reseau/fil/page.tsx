'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'
import { shareLink } from '@/lib/share'
import { downloadImage, downloadVideo } from '@/lib/watermark'

type Item = {
  id: string; user_id: string; content_type: string; text_content: string | null; image_url: string | null
  category: string; created_at: string; likes_count: number; comments_count: number
  total_coins_received: number; author: string; liked: boolean
}

const PAGE = 10
const WINDOW = 2 // médias chargés autour de la publication visible (mémoire maîtrisée)
const CATEGORY: Record<string, { label: string; cls: string }> = {
  offre: { label: '🏷️ Offre', cls: 'bg-amber-400 text-slate-900' },
  besoin: { label: '🔎 Besoin', cls: 'bg-sky-400 text-slate-900' },
  partenariat: { label: '🤝 Partenariat', cls: 'bg-emerald-400 text-slate-900' },
  conseil: { label: '💡 Conseil', cls: 'bg-violet-400 text-slate-900' },
  actu: { label: '📰 Actu', cls: 'bg-white/90 text-slate-900' },
}
const isVideo = (it: Item) => it.content_type === 'video'
const isImage = (it: Item) => it.content_type === 'image'
const fileName = (it: Item, ext: string) => `XAFEARN-${(it.author || 'membre').replace(/\s+/g, '-')}-${it.id.slice(0, 8)}.${ext}`

export default function FilPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [closed, setClosed] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [failed, setFailed] = useState(false)
  const [errMsg, setErrMsg] = useState<string>('')
  const [active, setActive] = useState(0)
  const [sound, setSound] = useState(true)
  const [me, setMe] = useState<string>('')
  const [toast, setToast] = useState<string | null>(null)
  const [dl, setDl] = useState<{ id: string; p: number } | null>(null)
  const [gifting, setGifting] = useState<Record<string, boolean>>({})
  const [burst, setBurst] = useState<{ id: string; n: number } | null>(null)
  const seen = useRef<Set<string>>(new Set())
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({})
  const itemRefs = useRef<Record<string, HTMLElement | null>>({})
  const feedRef = useRef<HTMLDivElement>(null)

  const flash = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(null), 2600) }, [])

  // Chargement d'une page par curseur (date + identifiant), sans doublon
  const loadPage = useCallback(async (cursor?: Item) => {
    if (fetching) return
    setFetching(true)
    setFailed(false)
    const args = cursor ? { p_before: cursor.created_at, p_before_id: cursor.id, p_limit: PAGE } : { p_limit: PAGE }
    let res: any = null
    let lastErr = ''
    for (let attempt = 0; attempt < 3 && !res?.success; attempt++) {
      const { data, error } = await supabase.rpc('feed_page', args)
      if (error) lastErr = error.message + (error.hint ? ' — ' + error.hint : '') + (error.code ? ` (code ${error.code})` : '')
      else if (data && data.success === false) lastErr = data.error || 'Réponse refusée par le serveur'
      res = error ? { success: false } : data
      if (!res?.success) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
    }
    setFetching(false)
    if (!res?.success) { setErrMsg(lastErr || 'Erreur inconnue'); setFailed(true); return }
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

  // Publication visible = lecture de sa vidéo ; les autres sont en pause (aucune lecture cachée)
  useEffect(() => {
    const root = feedRef.current
    if (!root) return
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.6) {
          const id = (e.target as HTMLElement).dataset.id!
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
      if (i === active) {
        v.muted = !sound
        v.play().catch(() => {})
      } else {
        v.pause()
      }
    })
  }, [active, sound, items])

  // Charger la page suivante avant d'arriver au bout
  useEffect(() => {
    if (hasMore && !fetching && items.length && active >= items.length - 3) {
      loadPage(items[items.length - 1])
    }
  }, [active, items, hasMore, fetching, loadPage])

  // Lien partagé : /dashboard/reseau/fil#<id> ouvre directement la publication
  const [jumped, setJumped] = useState(false)
  useEffect(() => {
    if (jumped || !items.length) return
    const target = window.location.hash.replace('#', '')
    if (!target) { setJumped(true); return }
    const el = itemRefs.current[target]
    if (el) { el.scrollIntoView({ behavior: 'auto' }); setJumped(true) }
    else if (!hasMore) setJumped(true)
    else if (!fetching) loadPage(items[items.length - 1])
  }, [items, jumped, hasMore, fetching, loadPage])

  const like = async (it: Item) => {
    const wasLiked = it.liked
    setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, liked: !wasLiked, likes_count: x.likes_count + (wasLiked ? -1 : 1) } : x))
    const { data, error } = await supabase.rpc('toggle_like', { p_post: it.id })
    if (error || !data?.success) {
      setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, liked: wasLiked, likes_count: it.likes_count } : x))
      return flash('Like impossible pour le moment.')
    }
    setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, liked: data.liked, likes_count: data.likes_count } : x))
  }

  const gift = async (it: Item) => {
    if (gifting[it.id]) return
    if (it.user_id === me) return flash('Tu ne peux pas t\'offrir un cadeau.')
    setGifting((g) => ({ ...g, [it.id]: true }))
    const { data, error } = await supabase.rpc('gift_post', { p_post: it.id, p_amount: 1 })
    setGifting((g) => ({ ...g, [it.id]: false }))
    if (error || !data?.success) return flash(data?.error || 'Cadeau impossible pour le moment.')
    setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, total_coins_received: x.total_coins_received + 1 } : x))
    setBurst({ id: it.id, n: Date.now() })
    setTimeout(() => setBurst((b) => (b && b.id === it.id ? null : b)), 900)
  }

  const share = async (it: Item) => {
    const text = `🎬 Vois cette publication sur XAFEARN, par ${it.author}.\nOuvre-la directement dans l'application 👇`
    const r = await shareLink(text, `${SITE_URL}/dashboard/reseau/fil#${it.id}`)
    if (r === 'copied') flash('Lien copié')
  }

  const download = async (it: Item) => {
    if (dl) return
    try {
      if (isImage(it) && it.image_url) {
        setDl({ id: it.id, p: 0.5 })
        await downloadImage(it.image_url, fileName(it, 'jpg'))
        flash('Image téléchargée ✅')
      } else if (isVideo(it) && it.image_url) {
        setDl({ id: it.id, p: 0 })
        await downloadVideo(it.image_url, fileName(it, 'webm'), (p) => setDl({ id: it.id, p }))
        flash('Vidéo téléchargée ✅')
      } else {
        flash('Cette publication n\'a pas de média à télécharger.')
      }
    } catch {
      // Repli : téléchargement direct du fichier d'origine (sans logo) si le navigateur refuse la copie
      if (it.image_url) {
        const a = document.createElement('a')
        a.href = it.image_url
        a.download = fileName(it, isVideo(it) ? 'mp4' : 'jpg')
        a.click()
        flash('Téléchargement lancé')
      } else {
        flash('Téléchargement impossible pour le moment.')
      }
    } finally {
      setDl(null)
    }
  }

  if (loading) {
    return <div className="min-h-dvh bg-[#05060A] flex items-center justify-center"><div className="w-9 h-9 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" /></div>
  }

  if (closed) {
    return (
      <main className="min-h-dvh bg-[#05060A] text-white flex flex-col items-center justify-center p-8 text-center gap-4">
        <img src="/logo.png" alt="XAFEARN" className="h-9 opacity-90" />
        <p className="text-lg font-black">Le fil est temporairement fermé</p>
        <p className="text-sm text-slate-400">Reviens dans quelques instants.</p>
        <Link href="/dashboard" className="mt-2 px-5 py-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 font-bold">Retour à l&apos;accueil</Link>
      </main>
    )
  }

  const nearby = (i: number) => Math.abs(i - active) <= WINDOW

  return (
    <main className="fixed inset-0 bg-[#05060A] text-white">
      {/* En-tête XAFEARN */}
      <header className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 pt-3 pb-2 bg-gradient-to-b from-black/70 to-transparent" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <button onClick={() => router.push('/dashboard/reseau')} aria-label="Retour" className="w-10 h-10 rounded-full bg-black/40 backdrop-blur flex items-center justify-center">←</button>
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="XAFEARN" className="h-7" />
        </div>
        <button onClick={() => setSound((s) => !s)} aria-label="Son" className="w-10 h-10 rounded-full bg-black/40 backdrop-blur flex items-center justify-center text-lg">{sound ? '🔊' : '🔇'}</button>
      </header>

      {/* Fil plein écran, défilement par publication */}
      <div ref={feedRef} className="h-full w-full overflow-y-auto snap-y snap-mandatory overscroll-contain" style={{ scrollbarWidth: 'none' }}>
        {items.map((it, i) => {
          const cat = CATEGORY[it.category] || CATEGORY.actu
          const near = nearby(i)
          return (
            <section
              key={it.id}
              data-id={it.id}
              ref={(el) => { itemRefs.current[it.id] = el }}
              className="relative h-full w-full snap-start snap-always flex items-center justify-center bg-[#05060A] overflow-hidden"
            >
              {/* Média */}
              {near && isVideo(it) && it.image_url && (
                <video
                  ref={(el) => { videoRefs.current[it.id] = el }}
                  src={it.image_url}
                  className="absolute inset-0 h-full w-full object-contain bg-black"
                  loop
                  playsInline
                  preload={i === active ? 'auto' : 'metadata'}
                  muted={!sound}
                  onClick={() => setSound((s) => !s)}
                />
              )}
              {near && isImage(it) && it.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.image_url} alt="" className="absolute inset-0 h-full w-full object-contain bg-black" loading={i === active ? 'eager' : 'lazy'} />
              )}
              {(!near || (!isVideo(it) && !isImage(it))) && (
                <div className={`absolute inset-0 flex items-center justify-center px-8 text-center ${!isVideo(it) && !isImage(it) ? 'bg-gradient-to-br from-sky-900 via-indigo-950 to-[#05060A]' : ''}`}>
                  {!isVideo(it) && !isImage(it) && <p className="text-xl font-black leading-snug">{it.text_content}</p>}
                </div>
              )}

              {/* Dégradé de lisibilité */}
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/30 to-transparent pointer-events-none" />

              {/* Infos : auteur, catégorie, texte */}
              <div className="absolute left-4 right-20 bottom-24 z-10 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center font-black text-sm ring-2 ring-white/30">{(it.author || '?').charAt(0).toUpperCase()}</span>
                  <p className="font-black text-sm">@{it.author}</p>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${cat.cls}`}>{cat.label}</span>
                </div>
                {it.text_content && (isVideo(it) || isImage(it)) && <p className="text-sm leading-snug line-clamp-3 drop-shadow">{it.text_content}</p>}
                <p className="text-[10px] text-white/60">Publié le {new Date(it.created_at).toLocaleDateString('fr-FR')}</p>
              </div>

              {/* Marque incrustée sur la publication */}
              <div className="absolute left-4 bottom-4 z-10 text-[10px] font-black tracking-widest text-white/80 flex items-center gap-1">
                <img src="/logo.png" alt="" className="h-3.5 opacity-90" /> XAFEARN
              </div>

              {/* Actions : like, cadeau, commentaires, partage, téléchargement */}
              <div className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-4">
                <button onClick={() => like(it)} aria-label="J'aime" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl backdrop-blur ${it.liked ? 'bg-sky-500' : 'bg-black/40'}`}>{it.liked ? '❤️' : '🤍'}</span>
                  <span className="text-[11px] font-black">{it.likes_count}</span>
                </button>

                <div className="relative">
                  <button onClick={() => gift(it)} disabled={!!gifting[it.id]} aria-label="Offrir un jeton" className="flex flex-col items-center gap-1 active:scale-90 transition disabled:opacity-60">
                    <span className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-900 flex items-center justify-center text-xl font-black shadow-lg shadow-amber-500/30">🪙</span>
                    <span className="text-[11px] font-black text-amber-300">{it.total_coins_received}</span>
                  </button>
                  {burst?.id === it.id && <span key={burst.n} className="absolute -top-6 left-1/2 -translate-x-1/2 text-amber-300 font-black text-sm animate-bounce">+1 🪙</span>}
                </div>

                <Link href={`/dashboard/reseau#${it.id}`} aria-label="Commentaires" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className="w-12 h-12 rounded-full bg-black/40 backdrop-blur flex items-center justify-center text-xl">💬</span>
                  <span className="text-[11px] font-black">{it.comments_count}</span>
                </Link>

                <button onClick={() => share(it)} aria-label="Partager" className="flex flex-col items-center gap-1 active:scale-90 transition">
                  <span className="w-12 h-12 rounded-full bg-black/40 backdrop-blur flex items-center justify-center text-xl">↗️</span>
                  <span className="text-[11px] font-black">Partager</span>
                </button>

                <button onClick={() => download(it)} disabled={!!dl} aria-label="Télécharger" className="flex flex-col items-center gap-1 active:scale-90 transition disabled:opacity-60">
                  <span className="w-12 h-12 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-xl shadow-lg shadow-sky-500/30">⬇️</span>
                  <span className="text-[11px] font-black">Télécharger</span>
                </button>
              </div>

              {/* Progression du téléchargement */}
              {dl?.id === it.id && (
                <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 z-40 bg-black/80 backdrop-blur rounded-2xl p-4 text-center space-y-2">
                  <p className="text-sm font-black">Préparation avec le logo XAFEARN…</p>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-sky-400 to-amber-400 transition-all" style={{ width: `${Math.round(dl.p * 100)}%` }} />
                  </div>
                  <p className="text-[11px] text-white/60">{Math.round(dl.p * 100)} %</p>
                </div>
              )}
            </section>
          )
        })}

        {/* Fin du fil ou chargement de la suite */}
        <section className="h-full w-full snap-start flex flex-col items-center justify-center gap-3 text-center px-8 bg-[#05060A]">
          {fetching && <div className="w-8 h-8 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" />}
          {!fetching && failed && (
            <>
              <p className="font-black">Impossible de charger la suite</p>
              <p className="text-[11px] text-rose-300 max-w-xs break-words">{errMsg}</p>
              <button onClick={() => loadPage(items[items.length - 1])} className="px-5 py-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 font-bold">Réessayer</button>
            </>
          )}
          {!fetching && !failed && !hasMore && (
            <>
              <img src="/logo.png" alt="XAFEARN" className="h-8 opacity-80" />
              <p className="font-black">Tu as tout vu pour le moment</p>
              <p className="text-xs text-white/50">Publie à ton tour pour alimenter le fil.</p>
            </>
          )}
        </section>
      </div>

      {toast && <div className="fixed left-1/2 -translate-x-1/2 bottom-28 z-[300] bg-white text-slate-900 text-xs font-black px-4 py-2 rounded-full shadow-xl max-w-[88%] text-center">{toast}</div>}
    </main>
  )
}
