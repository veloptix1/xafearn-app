'use client'

import { SITE_URL } from '@/lib/config'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import ReportButton from '@/components/ReportButton'
import { Stars, StarInput } from '@/components/formations/Stars'
import CertificateModal from '@/components/formations/CertificateModal'
import {
  DEFAULT_SETTINGS, LEVELS, levelLabel, fmtDuration, fmtNum, splitLines,
  type FormationSettings, type FormationCard, type FormationDetail, type Lesson, type Review,
} from '@/lib/formations'

type MyCourse = {
  id: string; title: string; cover_url: string | null; category: string | null; creator_name: string
  total: number; done: number; certificate_code: string | null
}
type Content = { content_type: string | null; content_media_url: string | null; content_text: string | null; resource_url: string | null }

const topPad = { paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }
const bottomPad = { paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.75rem)' }

const BackIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
)

const SORTS = [
  { key: 'popular', label: 'Populaires' },
  { key: 'new', label: 'Nouveautés' },
  { key: 'rating', label: 'Mieux notées' },
  { key: 'cheap', label: 'Moins chères' },
]

export default function FormationsPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [settings, setSettings] = useState<FormationSettings>(DEFAULT_SETTINGS)
  const [coins, setCoins] = useState(0)
  const [userName, setUserName] = useState('')
  const [tab, setTab] = useState<'explore' | 'mine'>('explore')
  const [notice, setNotice] = useState<{ text: string; tone: 'error' | 'success' } | null>(null)

  // Explorer
  const [list, setList] = useState<FormationCard[]>([])
  const [listLoading, setListLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [category, setCategory] = useState('Tout')
  const [level, setLevel] = useState('')
  const [sort, setSort] = useState('popular')
  const [mine, setMine] = useState<MyCourse[]>([])

  // Fiche + lecteur
  const [detail, setDetail] = useState<FormationDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [reviews, setReviews] = useState<Review[]>([])
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null)
  const [content, setContent] = useState<Content | null>(null)
  const [contentLoading, setContentLoading] = useState(false)
  const [buyTarget, setBuyTarget] = useState<{ kind: 'lesson'; lesson: Lesson } | { kind: 'bundle' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [showCert, setShowCert] = useState(false)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const openedFromLink = useRef(false)

  const flash = useCallback((text: string, tone: 'error' | 'success' = 'error') => setNotice({ text, tone }), [])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 3500)
    return () => clearTimeout(t)
  }, [notice])

  // ───────────── Chargement de la fiche ─────────────
  const loadDetail = useCallback(async (id: string, push: boolean) => {
    setDetailLoading(true)
    if (push) window.history.pushState({ xafSeries: 'detail' }, '', '#formation')
    const { data, error } = await supabase.rpc('get_formation_detail', { p_series_id: id })
    if (error || !data?.success) {
      flash(data?.error || 'Impossible de charger la formation.')
      setDetail(null)
      setDetailLoading(false)
      return null
    }
    const d = data as FormationDetail
    setDetail(d)
    setRating(d.my_review?.rating ?? 0)
    setComment(d.my_review?.comment ?? '')
    setDetailLoading(false)
    const rv = await supabase.rpc('get_course_reviews', { p_series_id: id, p_limit: 30 })
    setReviews(Array.isArray(rv.data) ? (rv.data as Review[]) : [])
    return d
  }, [supabase, flash])

  // Chargement initial
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      const [prof, st] = await Promise.all([
        supabase.from('profiles').select('full_name, coins_balance').eq('id', session.user.id).single(),
        supabase.rpc('get_formation_settings'),
      ])
      if (cancelled) return
      setCoins(Number(prof.data?.coins_balance || 0))
      setUserName(prof.data?.full_name || '')
      if (st.data) setSettings({ ...DEFAULT_SETTINGS, ...(st.data as FormationSettings) })
      setLoading(false)

      // Lien direct ?f=<id> (notification, partage)
      const f = new URLSearchParams(window.location.search).get('f')
      if (f && !openedFromLink.current) {
        openedFromLink.current = true
        void loadDetail(f, true)
      }
    })()
    return () => { cancelled = true }
  }, [supabase, router, loadDetail])

  // Recherche avec petite attente
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  // Liste des formations
  useEffect(() => {
    if (loading) return
    let cancelled = false
    ;(async () => {
      setListLoading(true)
      const { data, error } = await supabase.rpc('list_formations', {
        p_search: debounced, p_category: category === 'Tout' ? '' : category, p_level: level, p_sort: sort, p_limit: 60,
      })
      if (cancelled) return
      if (error) flash('Impossible de charger les formations.')
      setList(Array.isArray(data) ? (data as FormationCard[]) : [])
      setListLoading(false)
    })()
    return () => { cancelled = true }
  }, [supabase, loading, debounced, category, level, sort, flash])

  const loadMine = useCallback(async () => {
    const { data } = await supabase.rpc('my_courses')
    setMine(Array.isArray(data) ? (data as MyCourse[]) : [])
  }, [supabase])
  useEffect(() => { if (!loading && tab === 'mine') void loadMine() }, [loading, tab, loadMine])

  // Bouton retour du téléphone : lecteur → fiche → liste
  useEffect(() => {
    const onPop = () => {
      const st = window.history.state?.xafSeries
      if (st !== 'player') { setActiveLesson(null); setContent(null) }
      if (!st) { setDetail(null); setReviews([]) }
      setBuyTarget(null)
      setShowCert(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const goBack = () => window.history.back()

  // ───────────── Lecture d'une leçon ─────────────
  const isUnlocked = (l: Lesson) => !!detail && (l.is_free || detail.is_owner || detail.is_admin || detail.unlocked_ids.includes(l.id))

  const openLesson = async (l: Lesson) => {
    if (!detail) return
    setContentLoading(true)
    const { data, error } = await supabase.rpc('get_lesson_content', { p_episode_id: l.id })
    setContentLoading(false)
    if (error || !data?.success) { flash(data?.error || 'Impossible de charger la leçon.'); return }
    setContent(data as Content)
    if (!activeLesson) window.history.pushState({ xafSeries: 'player' }, '', '#lecon')
    setActiveLesson(l)
    void supabase.rpc('increment_episode_views', { p_episode_id: l.id, p_series_id: detail.formation.id })
  }

  const tapLesson = (l: Lesson) => {
    if (!detail || contentLoading) return
    if (isUnlocked(l)) void openLesson(l)
    else setBuyTarget({ kind: 'lesson', lesson: l })
  }

  const markDone = async () => {
    if (!activeLesson || !detail || busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('mark_lesson_done', { p_episode_id: activeLesson.id })
    setBusy(false)
    if (error || !data?.success) { flash(data?.error || 'Action impossible.'); return }
    setDetail((d) => d ? { ...d, done_ids: d.done_ids.includes(activeLesson.id) ? d.done_ids : [...d.done_ids, activeLesson.id], certificate_code: data.certificate_code ?? d.certificate_code } : d)
    if (data.certificate_code) { flash('🎓 Formation terminée : certificat obtenu !', 'success'); setShowCert(true) }
    else flash('Leçon terminée ✅', 'success')
  }

  // ───────────── Achat ─────────────
  const confirmBuy = async () => {
    if (!buyTarget || !detail || busy) return
    setBusy(true)
    const { data, error } = buyTarget.kind === 'lesson'
      ? await supabase.rpc('buy_lesson', { p_episode_id: buyTarget.lesson.id })
      : await supabase.rpc('buy_course', { p_series_id: detail.formation.id })
    setBusy(false)
    if (error || !data?.success) { flash(data?.error || 'Achat impossible.'); return }
    setCoins(Number(data.new_coins_balance ?? coins))
    const target = buyTarget
    setBuyTarget(null)
    const d = await loadDetail(detail.formation.id, false)
    flash(target.kind === 'bundle' ? `Formation débloquée (${data.lessons} leçons) 🎉` : 'Leçon débloquée 🎉', 'success')
    if (target.kind === 'lesson' && d) {
      const l = d.lessons.find((x) => x.id === target.lesson.id)
      if (l) void openLesson(l)
    }
  }

  const toggleFavorite = async () => {
    if (!detail) return
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return
    const fav = detail.is_favorite
    const res = fav
      ? await supabase.from('series_favorites').delete().eq('user_id', session.user.id).eq('series_id', detail.formation.id)
      : await supabase.from('series_favorites').insert({ user_id: session.user.id, series_id: detail.formation.id })
    if (res.error) { flash('Action impossible.'); return }
    setDetail({ ...detail, is_favorite: !fav })
    flash(fav ? 'Retirée des favoris' : 'Ajoutée aux favoris', 'success')
  }

  const sendReview = async () => {
    if (!detail || reviewBusy) return
    if (rating < 1) { flash('Choisis une note de 1 à 5 étoiles.'); return }
    setReviewBusy(true)
    const { data, error } = await supabase.rpc('submit_review', { p_series_id: detail.formation.id, p_rating: rating, p_comment: comment })
    setReviewBusy(false)
    if (error || !data?.success) { flash(data?.error || 'Envoi impossible.'); return }
    flash('Merci pour ton avis ⭐', 'success')
    await loadDetail(detail.formation.id, false)
  }

  const share = async (text: string, url: string) => {
    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title: 'XAFEARN', text, url, dialogTitle: 'Partager' })
      return
    } catch { /* hors application : on tente le partage du navigateur */ }
    try {
      if (navigator.share) { await navigator.share({ title: 'XAFEARN', text, url }); return }
      await navigator.clipboard.writeText(`${text} ${url}`)
      flash('Lien copié', 'success')
    } catch { /* annulé */ }
  }
  const shareFormation = () => detail && share(`🎓 Découvre la formation « ${detail.formation.title} » sur XAFEARN.\nOuvre-la directement dans l'application 👇`, `${SITE_URL}/series?f=${encodeURIComponent(detail.formation.id)}`)

  const noticeBanner = notice && (
    <div className={`fixed left-1/2 -translate-x-1/2 z-[400] px-4 py-2.5 rounded-full text-sm font-bold shadow-xl max-w-[90%] text-center ${notice.tone === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`} style={{ top: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
      {notice.text}
    </div>
  )

  // ───────────── Feuille d'achat ─────────────
  const buySheet = buyTarget && detail && (
    <div className="fixed inset-0 z-[350] bg-black/60 flex items-end" onClick={() => !busy && setBuyTarget(null)}>
      <div className="w-full bg-white rounded-t-3xl p-5" style={bottomPad} onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4" />
        {buyTarget.kind === 'lesson' ? (
          <>
            <p className="text-[11px] font-bold text-sky-600">LEÇON {buyTarget.lesson.episode_number}</p>
            <h3 className="text-lg font-black text-slate-900 leading-snug">{buyTarget.lesson.title}</h3>
            <div className="mt-4 flex items-center justify-between bg-slate-50 rounded-xl px-4 py-3">
              <span className="text-sm text-slate-600">Prix</span>
              <span className="font-black text-slate-900">{fmtNum(buyTarget.lesson.price_in_coins)} jetons</span>
            </div>
          </>
        ) : (
          <>
            <p className="text-[11px] font-bold text-emerald-600">FORMATION COMPLÈTE</p>
            <h3 className="text-lg font-black text-slate-900 leading-snug">{detail.formation.title}</h3>
            <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              <p className="text-sm text-slate-600">{detail.bundle.count} leçon{detail.bundle.count > 1 ? 's' : ''} restante{detail.bundle.count > 1 ? 's' : ''}</p>
              <p className="mt-1"><span className="line-through text-slate-400 text-sm mr-2">{fmtNum(detail.bundle.full_price)}</span><span className="font-black text-xl text-emerald-700">{fmtNum(detail.bundle.price)} jetons</span> <span className="text-xs font-bold text-emerald-700">-{detail.bundle.discount_pct}%</span></p>
            </div>
          </>
        )}
        <div className="mt-2 flex items-center justify-between px-1 text-xs text-slate-500">
          <span>Ton solde</span><span className="font-bold">{fmtNum(coins)} jetons</span>
        </div>
        {(() => {
          const price = buyTarget.kind === 'lesson' ? buyTarget.lesson.price_in_coins : detail.bundle.price
          return coins < price ? (
            <Link href="/dashboard/jetons/acheter" className="block text-center w-full mt-4 py-3.5 bg-amber-500 text-white font-bold rounded-xl">Acheter des jetons</Link>
          ) : (
            <button onClick={confirmBuy} disabled={busy} className="w-full mt-4 py-3.5 bg-sky-500 text-white font-bold rounded-xl disabled:opacity-60 active:bg-sky-600">
              {busy ? 'Achat en cours…' : buyTarget.kind === 'lesson' ? 'Débloquer et lire' : 'Tout débloquer'}
            </button>
          )
        })()}
        <button onClick={() => setBuyTarget(null)} disabled={busy} className="w-full mt-2 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
      </div>
    </div>
  )

  const certModal = showCert && detail?.certificate_code && (
    <CertificateModal
      name={userName || 'Étudiant XAFEARN'}
      formation={detail.formation.title}
      code={detail.certificate_code}
      onClose={() => setShowCert(false)}
      onShare={() => share(`🏆 J'ai terminé la formation « ${detail.formation.title} » sur XAFEARN ! (certificat n° ${detail.certificate_code})\nDécouvre-la directement dans l'application 👇`, SITE_URL)}
    />
  )

  if (loading) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  }

  if (!settings.enabled) {
    return (
      <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <p className="text-5xl mb-3">🎓</p>
        <h1 className="text-xl font-black text-slate-900">Les formations sont indisponibles</h1>
        <p className="text-sm text-slate-500 mt-1">Reviens un peu plus tard.</p>
        <Link href="/dashboard" className="mt-6 px-6 py-3 bg-slate-900 text-white font-bold rounded-xl">Retour</Link>
      </main>
    )
  }

  // ───────────── LECTEUR ─────────────
  if (activeLesson && detail && content) {
    const lessons = detail.lessons
    const idx = lessons.findIndex((e) => e.id === activeLesson.id)
    const prev = idx > 0 ? lessons[idx - 1] : null
    const next = idx >= 0 && idx < lessons.length - 1 ? lessons[idx + 1] : null
    const type = content.content_type
    const done = detail.done_ids.includes(activeLesson.id)
    return (
      <main className="fixed inset-0 z-40 bg-black flex flex-col">
        {noticeBanner}{buySheet}{certModal}
        <header className="px-3 pb-3 flex items-center gap-3 bg-black/80 shrink-0" style={topPad}>
          <button onClick={goBack} aria-label="Retour à la formation" className="w-10 h-10 shrink-0 text-white bg-white/15 rounded-full flex items-center justify-center active:bg-white/25"><BackIcon /></button>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] text-sky-400 font-bold">LEÇON {activeLesson.episode_number} / {lessons.length}</p>
            <p className="text-sm text-white font-bold truncate">{activeLesson.title}</p>
          </div>
          {done && <span className="text-[10px] font-black bg-emerald-500 text-white px-2 py-1 rounded-full">TERMINÉE</span>}
        </header>

        <div className="flex-1 min-h-0 flex items-center justify-center">
          {type === 'video' && content.content_media_url ? (
            <video key={activeLesson.id} src={content.content_media_url} controls autoPlay playsInline controlsList="nodownload" className="w-full max-h-full object-contain" />
          ) : type === 'image' && content.content_media_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={content.content_media_url} alt={activeLesson.title} className="w-full max-h-full object-contain" />
          ) : (
            <div className="w-full h-full overflow-y-auto overscroll-contain px-5 py-6 bg-slate-950">
              <p className="text-slate-100 text-[17px] leading-8 whitespace-pre-wrap break-words">{content.content_text || 'Aucun contenu.'}</p>
            </div>
          )}
        </div>

        <footer className="shrink-0 bg-black/80 px-3 pt-3 space-y-2" style={bottomPad}>
          {content.resource_url && (
            <a href={content.resource_url} target="_blank" rel="noopener noreferrer" className="block text-center py-2.5 rounded-xl bg-amber-400/15 text-amber-300 text-sm font-bold border border-amber-400/30">📎 Ressource de la leçon</a>
          )}
          {!detail.is_owner && !done && (
            <button onClick={markDone} disabled={busy} className="w-full py-3 rounded-xl bg-emerald-500 text-white text-sm font-black disabled:opacity-60 active:bg-emerald-600">{busy ? '…' : '✓ Marquer comme terminée'}</button>
          )}
          <div className="flex gap-3">
            <button onClick={() => prev && tapLesson(prev)} disabled={!prev || contentLoading} className="flex-1 py-3 rounded-xl bg-white/15 text-white text-sm font-bold disabled:opacity-30">← Précédente</button>
            <button onClick={() => next && tapLesson(next)} disabled={!next || contentLoading} className="flex-1 py-3 rounded-xl bg-sky-500 text-white text-sm font-bold disabled:opacity-30">
              {next && !isUnlocked(next) ? `Suivante 🔒 ${next.price_in_coins}` : 'Suivante →'}
            </button>
          </div>
        </footer>
      </main>
    )
  }

  // ───────────── FICHE FORMATION ─────────────
  if (detail || detailLoading) {
    const f = detail?.formation
    const doneCount = detail ? detail.done_ids.length : 0
    const total = detail ? detail.lessons.length : 0
    const pct = total ? Math.round((doneCount / total) * 100) : 0
    const canReview = !!detail && detail.reviews_enabled && !detail.is_owner && (detail.unlocked_ids.length > 0 || doneCount > 0)
    const firstToResume = detail?.lessons.find((l) => isUnlocked(l) && !detail.done_ids.includes(l.id)) ?? detail?.lessons[0]
    return (
      <main className="fixed inset-0 z-40 bg-slate-50 flex flex-col">
        {noticeBanner}{buySheet}{certModal}
        <header className="bg-white border-b px-3 pb-3 flex items-center gap-3 shrink-0" style={topPad}>
          <button onClick={goBack} aria-label="Retour" className="w-10 h-10 shrink-0 text-slate-600 bg-slate-100 rounded-full flex items-center justify-center active:bg-slate-200"><BackIcon /></button>
          <h1 className="font-bold text-slate-900 flex-1 truncate">{f?.title ?? 'Chargement…'}</h1>
          {detail && (
            <>
              <button onClick={shareFormation} aria-label="Partager" className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-slate-100 text-slate-600 active:bg-slate-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
              </button>
              <button onClick={toggleFavorite} aria-label={detail.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${detail.is_favorite ? 'bg-rose-100 text-rose-500' : 'bg-slate-100 text-slate-600'}`}>
                <svg className="w-5 h-5" fill={detail.is_favorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
              </button>
            </>
          )}
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain" style={bottomPad}>
          {detailLoading || !detail || !f ? (
            <div className="flex justify-center py-16"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
          ) : (
            <div className="p-4 space-y-5 max-w-lg mx-auto">
              {f.moderation_status !== 'approved' || !f.is_published ? (
                <p className="text-xs font-bold text-amber-800 bg-amber-100 border border-amber-200 rounded-xl px-3 py-2">Aperçu {detail.is_admin ? 'admin' : 'formateur'} : cette formation n&apos;est pas visible par les élèves ({f.moderation_status === 'approved' ? 'non publiée' : f.moderation_status}).</p>
              ) : null}

              {f.cover_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.cover_url} alt="" className="w-full aspect-video object-cover rounded-2xl bg-slate-200" />
              )}

              <div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {f.category && <span className="text-[10px] font-black bg-sky-100 text-sky-700 px-2 py-1 rounded-full">{f.category}</span>}
                  <span className="text-[10px] font-black bg-slate-200 text-slate-700 px-2 py-1 rounded-full">{levelLabel(f.level)}</span>
                  <span className="text-[10px] font-black bg-slate-200 text-slate-700 px-2 py-1 rounded-full uppercase">{f.language}</span>
                </div>
                <h2 className="text-xl font-black text-slate-900 leading-tight">{f.title}</h2>
                <p className="text-xs text-slate-500 mt-1">Par <b className="text-slate-700">{f.creator_name}</b></p>
                <div className="flex items-center gap-3 mt-2 text-xs text-slate-600">
                  <span className="flex items-center gap-1"><Stars value={f.rating_avg} /><b>{f.rating_count > 0 ? f.rating_avg.toFixed(1) : 'Nouveau'}</b>{f.rating_count > 0 && <span className="text-slate-400">({f.rating_count})</span>}</span>
                  <span>👥 {fmtNum(f.students_count)} élève{f.students_count > 1 ? 's' : ''}</span>
                  <span>📚 {total} leçon{total > 1 ? 's' : ''}</span>
                </div>
              </div>

              {pct > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-2"><span>Ta progression</span><span>{doneCount}/{total} · {pct}%</span></div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
                </div>
              )}

              {detail.certificate_code && (
                <button onClick={() => setShowCert(true)} className="w-full flex items-center gap-3 bg-gradient-to-r from-amber-100 to-amber-50 border border-amber-300 rounded-2xl p-4 text-left active:scale-[0.99] transition">
                  <span className="text-3xl">🎓</span>
                  <span className="flex-1"><span className="block font-black text-amber-900 text-sm">Voir mon certificat</span><span className="block text-[11px] text-amber-800">N° {detail.certificate_code}</span></span>
                  <span className="text-amber-700">›</span>
                </button>
              )}

              {firstToResume && !detail.is_owner && total > 0 && (
                <button onClick={() => tapLesson(firstToResume)} disabled={contentLoading} className="w-full py-3.5 bg-sky-500 text-white font-black rounded-xl active:bg-sky-600 disabled:opacity-60">
                  {doneCount > 0 ? `▶ Reprendre : leçon ${firstToResume.episode_number}` : `▶ Commencer : leçon ${firstToResume.episode_number}`}
                </button>
              )}

              {detail.bundle.count > 0 && !detail.is_owner && (
                <button onClick={() => setBuyTarget({ kind: 'bundle' })} className="w-full text-left bg-gradient-to-r from-emerald-500 to-teal-500 text-white rounded-2xl p-4 shadow-md active:scale-[0.99] transition">
                  <p className="text-[11px] font-black opacity-90">OFFRE FORMATION COMPLÈTE · -{detail.bundle.discount_pct}%</p>
                  <p className="mt-1 font-black text-lg">Tout débloquer : {fmtNum(detail.bundle.price)} jetons</p>
                  <p className="text-xs opacity-90"><span className="line-through">{fmtNum(detail.bundle.full_price)}</span> · {detail.bundle.count} leçon{detail.bundle.count > 1 ? 's' : ''} restante{detail.bundle.count > 1 ? 's' : ''}</p>
                </button>
              )}

              {f.description && (
                <div>
                  <h3 className="text-sm font-black text-slate-900 mb-1.5">À propos</h3>
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{f.description}</p>
                </div>
              )}
              {splitLines(f.objectives).length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <h3 className="text-sm font-black text-slate-900 mb-2">Ce que tu vas apprendre</h3>
                  <ul className="space-y-1.5">{splitLines(f.objectives).map((o) => <li key={o} className="flex gap-2 text-sm text-slate-700"><span className="text-emerald-500 font-black">✓</span><span>{o}</span></li>)}</ul>
                </div>
              )}
              {f.requirements && (
                <div>
                  <h3 className="text-sm font-black text-slate-900 mb-1.5">Pour qui ? Prérequis</h3>
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{f.requirements}</p>
                </div>
              )}

              <div>
                <h3 className="text-sm font-black text-slate-900 mb-2">Programme · {total} leçon{total > 1 ? 's' : ''}</h3>
                <div className="space-y-2">
                  {detail.lessons.length === 0 && <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4 text-center">Aucune leçon pour le moment.</p>}
                  {detail.lessons.map((l) => {
                    const unlocked = isUnlocked(l)
                    const ldone = detail.done_ids.includes(l.id)
                    return (
                      <button key={l.id} onClick={() => tapLesson(l)} disabled={contentLoading} className="w-full flex items-center gap-3 bg-white border border-slate-200 rounded-xl p-3 text-left active:bg-slate-50 disabled:opacity-70">
                        <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-sm font-black ${ldone ? 'bg-emerald-500 text-white' : unlocked ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>{ldone ? '✓' : l.episode_number}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-slate-900 truncate">{l.title}</span>
                          <span className="block text-[11px] text-slate-500 truncate">{[fmtDuration(l.duration_minutes), l.summary, l.has_resource ? '📎 ressource' : ''].filter(Boolean).join(' · ') || (l.is_free ? 'Aperçu gratuit' : '')}</span>
                        </span>
                        {l.is_free ? <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2 py-1 rounded-full">GRATUIT</span>
                          : unlocked ? <span className="text-[10px] font-black bg-sky-100 text-sky-700 px-2 py-1 rounded-full">DÉBLOQUÉE</span>
                          : <span className="text-[11px] font-black text-slate-800 bg-amber-100 px-2 py-1 rounded-full">🔒 {fmtNum(l.price_in_coins)}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {detail.reviews_enabled && (
                <div>
                  <h3 className="text-sm font-black text-slate-900 mb-2">Avis des élèves</h3>
                  {canReview && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-3">
                      <p className="text-xs font-bold text-slate-700 mb-2">{detail.my_review ? 'Modifier mon avis' : 'Donne ton avis'}</p>
                      <StarInput value={rating} onChange={setRating} />
                      <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} placeholder="Ce que tu as aimé (optionnel)" className="w-full mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
                      <button onClick={sendReview} disabled={reviewBusy} className="w-full mt-2 py-3 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-60 active:scale-[0.99]">{reviewBusy ? 'Envoi…' : 'Publier mon avis'}</button>
                    </div>
                  )}
                  {reviews.length === 0 ? (
                    <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4 text-center">Pas encore d&apos;avis. Sois le premier après ta première leçon !</p>
                  ) : (
                    <div className="space-y-2">
                      {reviews.map((r) => (
                        <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-3">
                          <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-800">{r.name}{r.mine && <span className="ml-1 text-sky-600">(toi)</span>}</span><Stars value={r.rating} size={12} /></div>
                          {r.comment && <p className="text-sm text-slate-600 mt-1 break-words">{r.comment}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!detail.is_owner && (
                <div className="flex justify-center pt-2"><ReportButton type="user" targetId={f.creator_id} /></div>
              )}
            </div>
          )}
        </div>
      </main>
    )
  }

  // ───────────── ACCUEIL : EXPLORER / MES FORMATIONS ─────────────
  const categories = ['Tout', ...settings.categories]
  const featured = category === 'Tout' && !level && !debounced && sort === 'popular' ? list.filter((s) => s.featured).slice(0, 6) : []
  const gridList = featured.length > 0 ? list.filter((s) => !s.featured) : list

  const card = (s: FormationCard) => (
    <button key={s.id} onClick={() => void loadDetail(s.id, true)} className="text-left bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm active:scale-[0.98] transition flex flex-col">
      <div className="relative aspect-[4/3] bg-gradient-to-br from-sky-100 to-indigo-100">
        {s.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.cover_url} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        )}
        <span className="absolute top-2 left-2 text-[9px] font-black bg-black/60 text-white px-2 py-0.5 rounded-full">{levelLabel(s.level)}</span>
        {s.free_lessons > 0 && <span className="absolute bottom-2 left-2 text-[9px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-full">{s.free_lessons} gratuite{s.free_lessons > 1 ? 's' : ''}</span>}
      </div>
      <div className="p-3 flex-1 flex flex-col">
        <p className="font-bold text-slate-900 text-sm leading-snug line-clamp-2">{s.title}</p>
        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{s.creator_name}</p>
        <div className="flex items-center gap-1 mt-1.5 text-[11px] text-slate-600">
          <Stars value={s.rating_avg} size={11} />
          <span className="font-bold">{s.rating_count > 0 ? s.rating_avg.toFixed(1) : 'Nouveau'}</span>
        </div>
        <div className="mt-auto pt-2 flex items-center justify-between text-[11px]">
          <span className="text-slate-500">👥 {fmtNum(s.students_count)}</span>
          <span className="font-black text-slate-900">{s.min_price ? `dès ${fmtNum(s.min_price)} 🪙` : 'Gratuit'}</span>
        </div>
      </div>
    </button>
  )

  return (
    <main className="min-h-screen bg-slate-50 pb-10">
      {noticeBanner}
      <header className="bg-white border-b border-slate-200 px-3 pb-3 sticky top-0 z-30" style={topPad}>
        <div className="flex items-center gap-3">
          <Link href="/dashboard" aria-label="Retour" className="w-10 h-10 shrink-0 text-slate-600 bg-slate-100 rounded-full flex items-center justify-center active:bg-slate-200"><BackIcon /></Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-black text-slate-900 leading-tight truncate">{settings.title}</h1>
            <p className="text-[11px] text-slate-500 truncate">{settings.subtitle}</p>
          </div>
          <Link href="/dashboard/jetons/acheter" className="shrink-0 text-xs font-black bg-amber-100 text-amber-800 px-3 py-2 rounded-full">🪙 {fmtNum(coins)}</Link>
        </div>
        <div className="flex gap-2 mt-3">
          {([['explore', 'Explorer'], ['mine', 'Mes formations']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex-1 py-2 rounded-xl text-sm font-bold transition ${tab === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{label}</button>
          ))}
        </div>
      </header>

      <div className="px-4 pt-4 max-w-lg mx-auto space-y-4">
        {tab === 'explore' ? (
          <>
            <Link href="/dashboard/studio" className="flex items-center gap-3 bg-gradient-to-r from-indigo-600 to-sky-500 text-white rounded-2xl p-4 shadow-md active:scale-[0.99] transition">
              <span className="text-3xl">🎤</span>
              <span className="flex-1"><span className="block font-black text-sm">Vends ta formation sur XAFEARN</span><span className="block text-[11px] opacity-90">Leçon par leçon, encaisse en jetons</span></span>
              <span className="text-lg">›</span>
            </Link>

            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une formation…" className="w-full p-3 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />

            <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1" style={{ scrollbarWidth: 'none' }}>
              {categories.map((c) => (
                <button key={c} onClick={() => setCategory(c)} className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold border transition ${category === c ? 'bg-sky-500 text-white border-sky-500' : 'bg-white text-slate-600 border-slate-200'}`}>{c}</button>
              ))}
            </div>

            <div className="flex gap-2">
              <select value={level} onChange={(e) => setLevel(e.target.value)} className="flex-1 p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700">
                <option value="">Tous niveaux</option>
                {LEVELS.filter((l) => l.key !== 'tous').map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="flex-1 p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700">
                {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>

            {featured.length > 0 && (
              <div>
                <h2 className="text-sm font-black text-slate-900 mb-2">⭐ En vedette</h2>
                <div className="flex gap-3 overflow-x-auto -mx-4 px-4 pb-2" style={{ scrollbarWidth: 'none' }}>
                  {featured.map((s) => (
                    <button key={s.id} onClick={() => void loadDetail(s.id, true)} className="relative shrink-0 w-64 aspect-[16/10] rounded-2xl overflow-hidden bg-gradient-to-br from-indigo-500 to-sky-500 text-left active:scale-[0.98] transition">
                      {s.cover_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.cover_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <div className="absolute bottom-0 p-3">
                        <p className="text-white font-black text-sm leading-snug line-clamp-2">{s.title}</p>
                        <p className="text-white/80 text-[11px] mt-0.5">{s.creator_name} · ⭐ {s.rating_count > 0 ? s.rating_avg.toFixed(1) : 'Nouveau'}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {listLoading ? (
              <div className="flex justify-center py-10"><div className="w-7 h-7 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
            ) : gridList.length === 0 && featured.length === 0 ? (
              <div className="text-center py-12 text-slate-500">
                <p className="text-4xl mb-2">🔎</p>
                <p className="font-bold text-slate-700">Aucune formation trouvée</p>
                <p className="text-xs mt-1">Essaie une autre catégorie ou un autre mot.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">{gridList.map(card)}</div>
            )}
          </>
        ) : (
          <>
            {mine.length === 0 ? (
              <div className="text-center py-14 text-slate-500">
                <p className="text-5xl mb-2">🎒</p>
                <p className="font-bold text-slate-700">Tu ne suis aucune formation</p>
                <p className="text-xs mt-1 mb-4">Débloque une leçon pour commencer.</p>
                <button onClick={() => setTab('explore')} className="px-5 py-2.5 bg-sky-500 text-white text-sm font-bold rounded-xl">Explorer</button>
              </div>
            ) : (
              <div className="space-y-3">
                {mine.map((c) => {
                  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0
                  return (
                    <button key={c.id} onClick={() => void loadDetail(c.id, true)} className="w-full flex gap-3 bg-white border border-slate-200 rounded-2xl p-3 text-left active:bg-slate-50">
                      <div className="relative w-20 h-20 shrink-0 rounded-xl overflow-hidden bg-gradient-to-br from-sky-100 to-indigo-100">
                        {c.cover_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.cover_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-slate-900 text-sm leading-snug line-clamp-2">{c.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{c.creator_name}</p>
                        <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} /></div>
                        <p className="text-[11px] font-bold text-slate-600 mt-1">{c.certificate_code ? '🎓 Certificat obtenu' : `${c.done}/${c.total} leçons · ${pct}%`}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
