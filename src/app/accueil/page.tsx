'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { IconHeart, IconComment, IconCoin } from '@/components/Icons'
import { videoThumb } from '@/lib/cloudinary'

type Item = { id: string; content_type: string; text_content: string | null; image_url: string | null; author: string; likes_count: number; comments_count: number; total_coins_received: number; created_at: string; user_id: string }
const PAGE = 20

export default function AccueilPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<Item[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = useCallback(async (more: boolean) => {
    if (busy) return
    setBusy(true); setErr('')
    const last = more ? items[items.length - 1] : undefined
    const args = last ? { p_before: last.created_at, p_before_id: last.id, p_limit: PAGE } : { p_limit: PAGE }
    const { data, error } = await supabase.rpc('feed_page', args)
    setBusy(false)
    if (error || !data?.success) return setErr(error?.message || data?.error || 'Chargement impossible')
    const fresh: Item[] = data.items || []
    setItems((p) => (more ? [...p, ...fresh.filter((x) => !p.some((y) => y.id === x.id))] : fresh))
    if (fresh.length < PAGE) setHasMore(false)
  }, [supabase, items, busy])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      await load(false)
      setLoading(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className="min-h-dvh bg-slate-950 text-white pb-32">
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur px-4 pb-3 flex items-center justify-between" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-8 w-8 rounded-xl" />
          <span className="font-black tracking-wide"><span>XAF</span><span className="text-sky-400">EARN</span></span>
        </div>
        <Link href="/dashboard/reseau" className="text-xs font-bold text-sky-300 px-3 py-2 rounded-full bg-white/5">Réseau</Link>
      </header>

      {loading ? (
        <div className="flex justify-center py-24"><div className="w-8 h-8 border-4 border-sky-900 border-t-sky-400 rounded-full animate-spin" /></div>
      ) : items.length === 0 ? (
        <p className="text-center text-sm text-white/50 py-24 px-8">Aucune publication pour le moment.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 px-3 pt-2">
          {items.map((it) => (
            <button key={it.id} onClick={() => router.push(`/fil#${it.id}`)} className="relative aspect-[9/14] rounded-2xl overflow-hidden bg-gradient-to-br from-slate-700 via-indigo-900 to-slate-900 text-left shadow-md active:scale-[0.98] transition">
              {it.content_type === 'video' && it.image_url ? (
                <>{videoThumb(it.image_url) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={videoThumb(it.image_url) as string} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <video src={`${it.image_url}#t=0.1`} muted playsInline preload="none" className="absolute inset-0 h-full w-full object-cover" />
                )}</>
              ) : it.content_type === 'image' && it.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <div className="absolute inset-0 p-4 flex items-center justify-center text-center font-black text-sm">{it.text_content}</div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent pointer-events-none" />
              <div className="absolute left-2 right-2 bottom-2 space-y-1">
                <p className="font-black text-xs truncate">@{it.author}</p>
                <div className="flex gap-2.5 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1"><IconHeart size={12} />{it.likes_count}</span>
                  <span className="inline-flex items-center gap-1"><IconComment size={12} />{it.comments_count}</span>
                  <span className="inline-flex items-center gap-1 text-amber-300"><IconCoin size={12} />{it.total_coins_received}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {items.length > 0 && hasMore && (
        <div className="flex justify-center py-6">
          <button onClick={() => load(true)} disabled={busy} className="px-5 py-2.5 rounded-full bg-white/10 text-sm font-bold disabled:opacity-50">{busy ? 'Chargement…' : 'Voir plus'}</button>
        </div>
      )}
      {err && <p className="text-center text-xs text-rose-300 px-6 pb-4">{err}</p>}

      {/* Barre du bas : un seul bouton */}
      <nav className="fixed inset-x-0 z-30 flex justify-center px-6" style={{ bottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}>
        <button onClick={() => router.push('/dashboard')} className="flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-black text-sm shadow-xl shadow-sky-500/30 active:scale-95 transition">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2" strokeWidth="2" /><rect x="14" y="3" width="7" height="7" rx="2" strokeWidth="2" /><rect x="3" y="14" width="7" height="7" rx="2" strokeWidth="2" /><rect x="14" y="14" width="7" height="7" rx="2" strokeWidth="2" /></svg>
          Tableau de bord
        </button>
      </nav>
    </main>
  )
}
