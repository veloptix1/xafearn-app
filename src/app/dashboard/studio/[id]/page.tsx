'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import Toast from '@/components/Toast'
import {
  DEFAULT_SETTINGS, LEVELS, STATUS_LABELS, fmtDuration, fmtNum, levelLabel,
  type FormationSettings,
} from '@/lib/formations'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500'
const lab = 'block text-xs font-bold text-slate-500 uppercase mb-1.5'

export default function FormationEditorPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  // Export statique : la page est « default », l'identifiant de la formation est dans le hash (#uuid)
  const [seriesId, setSeriesId] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [series, setSeries] = useState<any>(null)
  const [episodes, setEpisodes] = useState<any[]>([])
  const [unlockedEpisodeIds, setUnlockedEpisodeIds] = useState<string[]>([])
  const [settings, setSettings] = useState<FormationSettings>(DEFAULT_SETTINGS)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editLesson, setEditLesson] = useState<any>(null)

  // Édition de la formation
  const [eTitle, setETitle] = useState('')
  const [eDesc, setEDesc] = useState('')
  const [eObj, setEObj] = useState('')
  const [eReq, setEReq] = useState('')
  const [eLevel, setELevel] = useState('debutant')
  const [eCategory, setECategory] = useState('')

  // Nouvelle leçon
  const [epTitle, setEpTitle] = useState('')
  const [epSummary, setEpSummary] = useState('')
  const [epText, setEpText] = useState('')
  const [epMedia, setEpMedia] = useState<File | null>(null)
  const [epPrice, setEpPrice] = useState(10)
  const [epResource, setEpResource] = useState('')
  const [isUploading, setIsUploading] = useState(false)

  // Édition d'une leçon
  const [lTitle, setLTitle] = useState('')
  const [lSummary, setLSummary] = useState('')
  const [lResource, setLResource] = useState('')
  const [lPrice, setLPrice] = useState(10)

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3200)
  }

  // Lit l'identifiant dans le hash, et le relit si le hash change
  useEffect(() => {
    const read = () => setSeriesId(window.location.hash.replace('#', '').trim())
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const load = useCallback(async () => {
    if (!seriesId) { setLoading(false); setLoadError('Aucune formation sélectionnée.'); return }
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return router.push('/login')

    const { data: s, error: sErr } = await supabase.from('series').select('*').eq('id', seriesId).maybeSingle()
    if (sErr || !s) { setLoading(false); setLoadError(sErr?.message || 'Formation introuvable.'); return }
    if (s.creator_id !== user.id) { setLoading(false); setLoadError("Cette formation ne t'appartient pas."); return }
    setLoadError(null)
    setSeries(s)
    setETitle(s.title); setEDesc(s.description || ''); setEObj(s.objectives || ''); setEReq(s.requirements || '')
    setELevel(s.level || 'debutant'); setECategory(s.category || '')

    const [eps, st] = await Promise.all([
      supabase.from('episodes').select('id, episode_number, title, summary, is_free, price_in_coins, duration_minutes, resource_url, views_count').eq('series_id', seriesId).order('episode_number', { ascending: true }),
      supabase.rpc('get_formation_settings'),
    ])
    if (eps.error) showToast('Leçons non chargées : ' + eps.error.message, 'error')
    setEpisodes(eps.data || [])
    if (st.data) setSettings({ ...DEFAULT_SETTINGS, ...(st.data as FormationSettings) })
    // leçons déjà achetées (non supprimables)
    const ids = (eps.data || []).map((e: any) => e.id)
    if (ids.length) {
      const { data: sales } = await supabase.from('course_sales').select('episode_id, kind').eq('seller_id', user.id).eq('series_id', seriesId)
      const hasBundle = (sales || []).some((x: any) => x.kind === 'bundle')
      setUnlockedEpisodeIds(hasBundle ? ids : (sales || []).map((x: any) => x.episode_id).filter(Boolean))
    }
    setLoading(false)
  }, [supabase, seriesId, router])

  useEffect(() => { void load() }, [load])

  const handleSaveSeries = async () => {
    if (!eTitle.trim()) return showToast('Le titre est requis.', 'error')
    const { error } = await supabase.from('series').update({
      title: eTitle.trim(), description: eDesc.trim(), objectives: eObj.trim() || null, requirements: eReq.trim() || null,
      level: eLevel, category: eCategory,
    }).eq('id', seriesId)
    if (error) return showToast('Erreur : ' + error.message, 'error')
    showToast('Formation modifiée !')
    setIsEditOpen(false)
    void load()
  }

  const handleDeleteSeries = async () => {
    if ((series.sales_count || 0) > 0) return showToast('Cette formation a déjà été vendue : dépublie-la plutôt que de la supprimer.', 'error')
    if (!confirm('Supprimer DÉFINITIVEMENT cette formation et toutes ses leçons ?')) return
    const { error } = await supabase.from('series').delete().eq('id', seriesId)
    if (error) showToast('Erreur : ' + error.message, 'error')
    else router.push('/dashboard/studio')
  }

  const handleDeleteLesson = async (ep: any) => {
    if (unlockedEpisodeIds.includes(ep.id)) return showToast('Cette leçon a déjà été achetée : tu ne peux plus la supprimer.', 'error')
    if (!confirm(`Supprimer la leçon ${ep.episode_number} ?`)) return
    const { error } = await supabase.from('episodes').delete().eq('id', ep.id)
    if (error) showToast('Erreur : ' + error.message, 'error')
    else { showToast('Leçon supprimée.'); void load() }
  }

  const uploadToCloudinary = async (file: File) => {
    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
    if (!cloudName || !uploadPreset) throw new Error('Configuration Cloudinary manquante.')
    const formData = new FormData()
    formData.append('file', file)
    formData.append('upload_preset', uploadPreset)
    formData.append('folder', 'xafearn')
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, { method: 'POST', body: formData })
    if (!response.ok) {
      const errData = await response.json()
      throw new Error('Erreur Cloudinary : ' + (errData.error?.message || 'Inconnu'))
    }
    const data = await response.json()
    return data.secure_url as string
  }

  const nextNumber = episodes.reduce((m, e) => Math.max(m, e.episode_number), 0) + 1
  const nextIsFree = nextNumber <= settings.free_lessons

  const validResource = (u: string) => !u.trim() || /^https?:\/\/\S+\.\S+/.test(u.trim())

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validResource(epResource)) return showToast('Le lien de ressource doit commencer par http(s)://', 'error')
    if (!nextIsFree && (!epPrice || epPrice < settings.min_price || epPrice > settings.max_price)) {
      return showToast(`Le prix doit être entre ${settings.min_price} et ${settings.max_price} jetons.`, 'error')
    }
    setIsUploading(true)
    try {
      let mediaUrl: string | null = null
      let duration: number | null = null

      if (series.content_type === 'text') {
        const words = epText.trim().split(/\s+/).filter(Boolean).length
        duration = Math.max(1, Math.ceil(words / 180))
      } else if (epMedia) {
        if (series.content_type === 'video') {
          duration = await new Promise<number>((resolve, reject) => {
            const video = document.createElement('video')
            video.preload = 'metadata'
            video.onloadedmetadata = () => {
              window.URL.revokeObjectURL(video.src)
              if (video.duration > settings.max_video_minutes * 60) reject(new Error(`La vidéo ne doit pas dépasser ${settings.max_video_minutes} minutes.`))
              else resolve(Math.max(1, Math.ceil(video.duration / 60)))
            }
            video.onerror = () => reject(new Error('Fichier vidéo invalide ou corrompu.'))
            video.src = URL.createObjectURL(epMedia)
          })
          showToast('Compression et envoi de la vidéo...')
          mediaUrl = await uploadToCloudinary(epMedia)
        } else {
          const ext = epMedia.name.split('.').pop() || 'jpg'
          const fileName = `ep-${seriesId}-${nextNumber}-${Date.now()}.${ext}`
          const { error: upErr } = await supabase.storage.from('campaign-images').upload(fileName, epMedia, { contentType: epMedia.type })
          if (upErr) throw new Error('Upload image échoué : ' + upErr.message)
          mediaUrl = supabase.storage.from('campaign-images').getPublicUrl(fileName).data.publicUrl
        }
      }
      if (series.content_type !== 'text' && !mediaUrl) throw new Error("Le fichier n'a pas été envoyé correctement.")

      const { error } = await supabase.from('episodes').insert({
        series_id: seriesId, episode_number: nextNumber, title: epTitle.trim() || `Leçon ${nextNumber}`,
        summary: epSummary.trim() || null, content_text: series.content_type === 'text' ? epText : null,
        content_media_url: mediaUrl, duration_minutes: duration, resource_url: epResource.trim() || null,
        is_free: nextIsFree, price_in_coins: nextIsFree ? null : epPrice,
      })
      if (error) throw error

      showToast(`Leçon ${nextNumber} ajoutée !`)
      setIsAddOpen(false)
      setEpTitle(''); setEpSummary(''); setEpText(''); setEpMedia(null); setEpPrice(10); setEpResource('')
      void load()
    } catch (err: any) {
      showToast('Erreur : ' + err.message, 'error')
    } finally {
      setIsUploading(false)
    }
  }

  const openEditLesson = (ep: any) => {
    setEditLesson(ep); setLTitle(ep.title); setLSummary(ep.summary || ''); setLResource(ep.resource_url || ''); setLPrice(ep.price_in_coins || settings.min_price)
  }
  const handleSaveLesson = async () => {
    if (!editLesson) return
    if (!lTitle.trim()) return showToast('Le titre est requis.', 'error')
    if (!validResource(lResource)) return showToast('Le lien de ressource doit commencer par http(s)://', 'error')
    const patch: any = { title: lTitle.trim(), summary: lSummary.trim() || null, resource_url: lResource.trim() || null }
    if (!editLesson.is_free) {
      if (!lPrice || lPrice < settings.min_price || lPrice > settings.max_price) return showToast(`Le prix doit être entre ${settings.min_price} et ${settings.max_price} jetons.`, 'error')
      patch.price_in_coins = lPrice
    }
    const { error } = await supabase.from('episodes').update(patch).eq('id', editLesson.id)
    if (error) return showToast('Erreur : ' + error.message, 'error')
    showToast('Leçon modifiée !')
    setEditLesson(null)
    void load()
  }

  const handleTogglePublish = async () => {
    if (!series.is_published && episodes.length === 0) return showToast('Ajoute au moins une leçon avant de publier.', 'error')
    if (!series.is_published && episodes.length <= settings.free_lessons) {
      if (!confirm(`Ta formation n'a que ${episodes.length} leçon(s), toutes gratuites : tu ne gagneras rien tant que tu n'ajoutes pas de leçons payantes. Publier quand même ?`)) return
    }
    const { error } = await supabase.from('series').update({ is_published: !series.is_published }).eq('id', seriesId)
    if (error) return showToast('Erreur : ' + error.message, 'error')
    showToast(series.is_published ? 'Formation dépubliée.' : settings.require_approval ? 'Envoyée à l\'équipe pour validation ✅' : 'Formation publiée !')
    void load()
  }

  if (loading) return <div className="text-center py-20 text-slate-500">Chargement...</div>
  if (!series) return (
    <main className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
      <p className="text-4xl mb-3">🎓</p>
      <p className="font-bold text-slate-900">{loadError || 'Formation introuvable.'}</p>
      <Link href="/dashboard/studio" className="mt-6 px-6 py-3 bg-sky-500 text-white font-bold rounded-xl">Retour au studio</Link>
    </main>
  )

  const st = STATUS_LABELS[series.moderation_status] ?? STATUS_LABELS.approved
  const earnings = series.total_earnings || 0

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <header className="bg-white border-b border-slate-200 px-4 py-4 sticky top-0 z-50 flex justify-between items-center gap-2" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/studio" className="text-slate-500 bg-slate-100 p-2 rounded-full shrink-0">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="text-sm font-bold text-slate-900 truncate flex-1 px-1">{series.title}</h1>
        <button onClick={() => setIsAddOpen(true)} className="px-3 py-2 bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold rounded-lg transition shrink-0">+ Leçon</button>
      </header>

      <div className="p-4 max-w-2xl mx-auto mt-2 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="flex gap-4 items-center mb-4">
            {series.cover_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={series.cover_url} className="w-20 h-20 rounded-xl object-cover bg-slate-100" alt={series.title} />
            ) : (
              <div className="w-20 h-20 bg-slate-100 rounded-xl flex items-center justify-center text-3xl">🎓</div>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="font-black text-slate-900 leading-snug">{series.title}</h2>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${series.is_published ? st.cls : 'bg-slate-100 text-slate-600'}`}>{series.is_published ? st.label : 'Brouillon'}</span>
                <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{levelLabel(series.level)}</span>
              </div>
              <p className="text-xs text-amber-700 font-bold mt-1.5 bg-amber-50 inline-block px-2 py-0.5 rounded">🪙 {fmtNum(earnings)} gagnés · 👥 {series.students_count || 0} élèves</p>
            </div>
          </div>

          {series.moderation_status === 'rejected' && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 mb-3"><b>Formation refusée :</b> {series.rejection_reason || 'contenu non conforme'}. Corrige-la puis republie-la.</p>
          )}
          {series.moderation_status === 'suspended' && (
            <p className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 mb-3"><b>Formation suspendue.</b> {series.rejection_reason || ''} Contacte le support.</p>
          )}
          {series.is_published && series.moderation_status === 'pending' && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-3">⏳ En attente de validation par l&apos;équipe. Tu seras notifié.</p>
          )}

          <div className="flex flex-wrap gap-2">
            <Link href={`/series?f=${seriesId}`} className="px-3 py-2 bg-sky-50 text-sky-600 border border-sky-200 rounded-lg text-xs font-bold hover:bg-sky-100 transition">Voir la page</Link>
            <button onClick={() => setIsEditOpen(true)} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition">Modifier</button>
            <button onClick={handleTogglePublish} className={`px-3 py-2 rounded-lg text-xs font-bold transition ${series.is_published ? 'bg-slate-100 hover:bg-slate-200 text-slate-600' : 'bg-emerald-500 hover:bg-emerald-600 text-white'}`}>
              {series.is_published ? 'Dépublier' : 'Publier'}
            </button>
            <button onClick={handleDeleteSeries} className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-xs font-bold ml-auto transition">Supprimer</button>
          </div>
        </div>

        <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3 text-[11px] text-sky-900 leading-relaxed">
          💡 Les <b>{settings.free_lessons}</b> premières leçons sont gratuites : elles servent d&apos;aperçu pour convaincre. Les suivantes se vendent <b>{settings.min_price}–{settings.max_price} jetons</b> et tu gardes <b>{100 - (series.commission_pct ?? settings.commission_pct)}%</b> de chaque vente. Les élèves peuvent aussi acheter la formation complète avec une remise.
        </div>

        <div>
          <h3 className="font-bold text-slate-900 mb-3">Leçons ({episodes.length})</h3>
          {episodes.length === 0 ? (
            <div className="bg-white border border-slate-200 p-8 rounded-2xl text-center">
              <p className="text-slate-500 text-sm mb-4">Aucune leçon pour le moment.</p>
              <button onClick={() => setIsAddOpen(true)} className="px-4 py-2 bg-sky-500 text-white text-xs font-bold rounded-lg">Ajouter la première leçon</button>
            </div>
          ) : (
            <div className="space-y-2">
              {episodes.map((ep: any) => (
                <div key={ep.id} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3 shadow-sm">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center text-sm font-black">{ep.episode_number}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 text-sm truncate">{ep.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {ep.is_free ? '🎁 Gratuit' : `🪙 ${ep.price_in_coins} jetons`}{ep.duration_minutes ? ` · ${fmtDuration(ep.duration_minutes)}` : ''}{ep.resource_url ? ' · 📎' : ''} · 👁️ {ep.views_count || 0}
                    </p>
                  </div>
                  <button onClick={() => openEditLesson(ep)} className="px-2.5 py-1.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-lg">Éditer</button>
                  <button onClick={() => handleDeleteLesson(ep)} className="px-2.5 py-1.5 bg-red-50 text-red-600 text-xs font-bold rounded-lg">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modifier la formation */}
      {isEditOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 max-h-[92vh] overflow-y-auto space-y-3">
            <h2 className="font-bold text-lg">Modifier la formation</h2>
            <div><label className={lab}>Titre</label><input type="text" value={eTitle} onChange={(e) => setETitle(e.target.value)} maxLength={80} className={input} /></div>
            <div><label className={lab}>Description</label><textarea value={eDesc} onChange={(e) => setEDesc(e.target.value)} rows={3} className={`${input} resize-none`} /></div>
            <div><label className={lab}>Ce que l&apos;élève va apprendre (une idée par ligne)</label><textarea value={eObj} onChange={(e) => setEObj(e.target.value)} rows={4} className={`${input} resize-none`} /></div>
            <div><label className={lab}>Pour qui ? Prérequis</label><input type="text" value={eReq} onChange={(e) => setEReq(e.target.value)} className={input} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={lab}>Catégorie</label><select value={eCategory} onChange={(e) => setECategory(e.target.value)} className={input}>{[...new Set([eCategory, ...settings.categories].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
              <div><label className={lab}>Niveau</label><select value={eLevel} onChange={(e) => setELevel(e.target.value)} className={input}>{LEVELS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}</select></div>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={() => setIsEditOpen(false)} className="flex-1 py-3 bg-slate-100 text-slate-700 font-bold rounded-xl text-sm">Annuler</button>
              <button onClick={handleSaveSeries} className="flex-1 py-3 bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl text-sm transition">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {/* Éditer une leçon */}
      {editLesson && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-3">
            <h2 className="font-bold text-lg">Leçon {editLesson.episode_number}</h2>
            <div><label className={lab}>Titre</label><input type="text" value={lTitle} onChange={(e) => setLTitle(e.target.value)} className={input} /></div>
            <div><label className={lab}>Résumé (une phrase)</label><input type="text" maxLength={120} value={lSummary} onChange={(e) => setLSummary(e.target.value)} className={input} /></div>
            <div><label className={lab}>Lien de ressource (PDF, Drive…)</label><input type="url" placeholder="https://…" value={lResource} onChange={(e) => setLResource(e.target.value)} className={input} /></div>
            {!editLesson.is_free && (
              <div><label className={lab}>Prix ({settings.min_price} à {settings.max_price} jetons)</label><input type="number" min={settings.min_price} max={settings.max_price} value={lPrice} onChange={(e) => setLPrice(parseInt(e.target.value))} className={input} /></div>
            )}
            <div className="flex gap-2 pt-1">
              <button onClick={() => setEditLesson(null)} className="flex-1 py-3 bg-slate-100 text-slate-700 font-bold rounded-xl text-sm">Annuler</button>
              <button onClick={handleSaveLesson} className="flex-1 py-3 bg-sky-500 text-white font-bold rounded-xl text-sm">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {/* Nouvelle leçon */}
      {isAddOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 max-h-[92vh] overflow-y-auto">
            <h2 className="font-bold text-lg mb-3">Nouvelle leçon {nextNumber}</h2>
            {nextIsFree ? (
              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl mb-4 text-xs text-emerald-800 font-medium">🎁 Cette leçon sera GRATUITE : les {settings.free_lessons} premières servent d&apos;aperçu.</div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl mb-4 text-xs text-amber-900 font-medium">🪙 Leçon payante : tu reçois {100 - (series.commission_pct ?? settings.commission_pct)}% du prix à chaque achat.</div>
            )}
            <form onSubmit={handleAddLesson} className="space-y-4">
              <div><label className={lab}>Titre</label><input type="text" placeholder={`Leçon ${nextNumber}`} value={epTitle} onChange={(e) => setEpTitle(e.target.value)} className={input} /></div>
              <div><label className={lab}>Résumé (optionnel)</label><input type="text" maxLength={120} placeholder="Ce que l'élève retient de cette leçon" value={epSummary} onChange={(e) => setEpSummary(e.target.value)} className={input} /></div>

              {series.content_type === 'text' ? (
                <div><label className={lab}>Contenu</label><textarea required placeholder="Écris ta leçon ici..." value={epText} onChange={(e) => setEpText(e.target.value)} rows={8} className={`${input} resize-none`} /></div>
              ) : (
                <div>
                  <label className={lab}>{series.content_type === 'video' ? 'Vidéo de la leçon' : 'Image / diapositive'}</label>
                  <div className="border-2 border-dashed border-slate-200 hover:border-sky-400 rounded-xl p-4 text-center transition">
                    <input type="file" required accept={series.content_type === 'video' ? 'video/*' : 'image/*'} onChange={(e) => setEpMedia(e.target.files?.[0] || null)} className="w-full text-xs text-slate-500" />
                  </div>
                  {series.content_type === 'video' && <p className="text-xs text-emerald-600 mt-2 font-medium">🚀 Compression automatique (max {settings.max_video_minutes} min). La durée est détectée toute seule.</p>}
                </div>
              )}

              <div><label className={lab}>Ressource à télécharger (optionnel)</label><input type="url" placeholder="https://… (PDF, Drive, Notion)" value={epResource} onChange={(e) => setEpResource(e.target.value)} className={input} /></div>

              {!nextIsFree && (
                <div>
                  <label className={lab}>Prix ({settings.min_price} à {settings.max_price} jetons)</label>
                  <input type="number" min={settings.min_price} max={settings.max_price} required value={epPrice} onChange={(e) => setEpPrice(parseInt(e.target.value))} className={input} />
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setIsAddOpen(false)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition">Annuler</button>
                <button type="submit" disabled={isUploading} className="flex-1 py-3 bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl text-sm transition disabled:opacity-50">{isUploading ? 'Traitement...' : 'Ajouter la leçon'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
