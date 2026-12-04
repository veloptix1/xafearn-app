'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import Toast from '@/components/Toast'
import { Stars } from '@/components/formations/Stars'
import {
  DEFAULT_SETTINGS, LEVELS, CONTENT_TYPES, STATUS_LABELS, fmtNum,
  type FormationSettings,
} from '@/lib/formations'

type Dash = {
  totals: { net: number; sales: number; last30_net: number; students: number; views: number; lessons: number }
  formations: {
    id: string; title: string; cover_url: string | null; content_type: string | null; category: string | null
    is_published: boolean; moderation_status: string; rejection_reason: string | null
    students_count: number; sales_count: number; total_earnings: number; rating_avg: number; rating_count: number; lessons: number
  }[]
  recent: { at: string; title: string; net: number; kind: string }[]
}

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500'
const lab = 'block text-xs font-bold text-slate-500 uppercase mb-1.5'

export default function StudioPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState('')
  const [dash, setDash] = useState<Dash | null>(null)
  const [settings, setSettings] = useState<FormationSettings>(DEFAULT_SETTINGS)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [objectives, setObjectives] = useState('')
  const [requirements, setRequirements] = useState('')
  const [type, setType] = useState<'text' | 'image' | 'video'>('video')
  const [category, setCategory] = useState('')
  const [level, setLevel] = useState('debutant')
  const [language, setLanguage] = useState('fr')
  const [cover, setCover] = useState<File | null>(null)
  const [isCreating, setIsCreating] = useState(false)

  const showToast = (message: string, t: 'success' | 'error' = 'success') => {
    setToast({ message, type: t })
    setTimeout(() => setToast(null), 3000)
  }

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return router.push('/login')
    setUserId(user.id)
    const [d, st] = await Promise.all([supabase.rpc('creator_dashboard'), supabase.rpc('get_formation_settings')])
    if (d.data?.success) setDash(d.data as Dash)
    if (st.data) {
      const s = { ...DEFAULT_SETTINGS, ...(st.data as FormationSettings) }
      setSettings(s)
      setCategory((c) => c || s.categories[s.categories.length - 1] || 'Général')
    }
    setLoading(false)
  }, [supabase, router])

  useEffect(() => { void load() }, [load])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return showToast('Le titre est requis.', 'error')
    if (!description.trim()) return showToast('Décris ta formation en quelques phrases.', 'error')
    setIsCreating(true)
    try {
      let coverUrl: string | null = null
      if (cover) {
        const ext = cover.name.split('.').pop()
        const fileName = `cover-${userId}-${Date.now()}.${ext}`
        const { error: upErr } = await supabase.storage.from('campaign-images').upload(fileName, cover)
        if (upErr) throw new Error('Erreur upload couverture : ' + upErr.message)
        coverUrl = supabase.storage.from('campaign-images').getPublicUrl(fileName).data.publicUrl
      }
      const { data, error } = await supabase.from('series').insert({
        creator_id: userId, title: title.trim(), description: description.trim(), content_type: type, category,
        level, language, objectives: objectives.trim() || null, requirements: requirements.trim() || null,
        cover_url: coverUrl, is_published: false,
      }).select('id').single()
      if (error) throw error
      showToast('Formation créée ! Ajoute ta première leçon.')
      setIsCreateOpen(false)
      setTitle(''); setDescription(''); setObjectives(''); setRequirements(''); setCover(null)
      if (data?.id) router.push(`/dashboard/studio/placeholder#${data.id}`)
      else void load()
    } catch (err: any) {
      showToast(err.message || 'Création impossible.', 'error')
    } finally {
      setIsCreating(false)
    }
  }

  if (loading) return <div className="text-center py-20 text-slate-500">Chargement...</div>

  const t = dash?.totals
  const list = dash?.formations ?? []

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <header className="bg-white border-b border-slate-200 px-4 py-4 sticky top-0 z-50 flex justify-between items-center" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <div className="flex items-center gap-3">
          <Link href="/series" className="text-slate-500 bg-slate-100 p-2 rounded-full"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg></Link>
          <h1 className="text-lg font-black text-slate-900">Studio formateur</h1>
        </div>
        <button onClick={() => setIsCreateOpen(true)} className="px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold rounded-xl transition shadow-sm">+ Nouvelle formation</button>
      </header>

      <div className="p-4 max-w-2xl mx-auto mt-2 space-y-5">
        <div className="bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl p-5 text-white shadow-md">
          <p className="text-[11px] font-bold text-amber-100 uppercase tracking-wider">Tes gains nets</p>
          <p className="text-4xl font-black mt-1">🪙 {fmtNum(t?.net ?? 0)}</p>
          <p className="text-xs text-amber-100 mt-1">+{fmtNum(t?.last30_net ?? 0)} ces 30 derniers jours · commission XAFEARN : {settings.commission_pct}%</p>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {[
            { l: 'Élèves', v: t?.students ?? 0, i: '👥' },
            { l: 'Ventes', v: t?.sales ?? 0, i: '🛒' },
            { l: 'Leçons', v: t?.lessons ?? 0, i: '📚' },
            { l: 'Vues', v: t?.views ?? 0, i: '👁️' },
          ].map((x) => (
            <div key={x.l} className="bg-white border border-slate-200 rounded-2xl py-3 text-center shadow-sm">
              <p className="text-base">{x.i}</p>
              <p className="text-lg font-black text-slate-900 leading-tight">{fmtNum(x.v)}</p>
              <p className="text-[9px] font-bold text-slate-500 uppercase">{x.l}</p>
            </div>
          ))}
        </div>

        {settings.require_approval && (
          <p className="text-[11px] text-sky-800 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">ℹ️ Chaque formation est vérifiée par l&apos;équipe avant d&apos;apparaître dans la boutique. Tu es notifié dès qu&apos;elle est validée.</p>
        )}

        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900">Mes formations</h2>
            <span className="text-xs font-bold text-slate-400">{list.length}</span>
          </div>

          {list.length === 0 ? (
            <div className="bg-white border border-slate-200 p-8 rounded-3xl text-center shadow-sm">
              <div className="text-5xl mb-3">🎓</div>
              <h3 className="font-bold text-lg text-slate-900 mb-2">Vends ta première formation</h3>
              <p className="text-sm text-slate-500 mb-5">Au lieu de la vendre une seule fois ailleurs, découpe-la en leçons et encaisse à chaque leçon débloquée.</p>
              <button onClick={() => setIsCreateOpen(true)} className="px-6 py-3 bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl transition">Créer ma formation</button>
            </div>
          ) : (
            <div className="space-y-3">
              {list.map((s) => {
                const st = STATUS_LABELS[s.moderation_status] ?? STATUS_LABELS.approved
                return (
                  <Link key={s.id} href={`/dashboard/studio/placeholder#${s.id}`} className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm active:bg-slate-50 transition flex gap-3 items-center">
                    {s.cover_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.cover_url} className="w-16 h-20 rounded-xl object-cover bg-slate-100" alt={s.title} />
                    ) : (
                      <div className="w-16 h-20 bg-slate-100 rounded-xl flex items-center justify-center text-2xl">🎓</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-slate-900 truncate">{s.title}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${s.is_published ? st.cls : 'bg-slate-100 text-slate-600'}`}>{s.is_published ? st.label : 'Brouillon'}</span>
                        <span className="text-[10px] text-slate-500">{s.lessons} leçon{s.lessons > 1 ? 's' : ''}</span>
                        {s.rating_count > 0 && <span className="flex items-center gap-1 text-[10px] text-slate-600"><Stars value={s.rating_avg} size={10} />{s.rating_avg.toFixed(1)}</span>}
                      </div>
                      {s.moderation_status === 'rejected' && s.rejection_reason && <p className="text-[11px] text-rose-600 mt-1 line-clamp-2">Refusée : {s.rejection_reason}</p>}
                      <div className="flex items-center gap-3 mt-1.5">
                        <p className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">🪙 {fmtNum(s.total_earnings)}</p>
                        <p className="text-[11px] text-slate-500">👥 {s.students_count} · 🛒 {s.sales_count}</p>
                      </div>
                    </div>
                    <span className="text-slate-300 text-xl">›</span>
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        {(dash?.recent.length ?? 0) > 0 && (
          <div>
            <h2 className="font-bold text-slate-900 mb-3">Dernières ventes</h2>
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {dash!.recent.map((r, i) => (
                <div key={i} className="flex items-center justify-between p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">{r.title}</p>
                    <p className="text-[11px] text-slate-500">{r.kind === 'bundle' ? 'Formation complète' : 'Leçon'} · {new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</p>
                  </div>
                  <span className="text-sm font-black text-emerald-600">+{fmtNum(r.net)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 max-h-[92vh] overflow-y-auto">
            <h2 className="font-bold text-lg mb-4">Créer une formation</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className={lab}>Titre</label>
                <input type="text" required maxLength={80} placeholder="Ex : Vendre sur Facebook en partant de zéro" value={title} onChange={(e) => setTitle(e.target.value)} className={input} />
              </div>
              <div>
                <label className={lab}>Description</label>
                <textarea required placeholder="À qui s'adresse cette formation et ce qu'elle apporte…" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={`${input} resize-none`} />
              </div>
              <div>
                <label className={lab}>Ce que l&apos;élève va apprendre <span className="normal-case font-normal">(une idée par ligne)</span></label>
                <textarea placeholder={'Créer une page professionnelle\nPublier des annonces qui vendent\nGérer ses clients'} value={objectives} onChange={(e) => setObjectives(e.target.value)} rows={4} className={`${input} resize-none`} />
              </div>
              <div>
                <label className={lab}>Pour qui ? Prérequis <span className="normal-case font-normal">(optionnel)</span></label>
                <input type="text" placeholder="Ex : aucun, juste un téléphone" value={requirements} onChange={(e) => setRequirements(e.target.value)} className={input} />
              </div>
              <div>
                <label className={lab}>Format des leçons</label>
                <div className="flex gap-2">
                  {CONTENT_TYPES.map((c) => (
                    <button key={c.key} type="button" onClick={() => setType(c.key as 'text' | 'image' | 'video')} className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition ${type === c.key ? 'bg-sky-500 text-white shadow-md' : 'bg-slate-100 text-slate-600'}`}>{c.icon} {c.label.split(' ')[0]}</button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={lab}>Catégorie</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className={input}>{settings.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                </div>
                <div>
                  <label className={lab}>Niveau</label>
                  <select value={level} onChange={(e) => setLevel(e.target.value)} className={input}>{LEVELS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}</select>
                </div>
              </div>
              <div>
                <label className={lab}>Langue</label>
                <select value={language} onChange={(e) => setLanguage(e.target.value)} className={input}>
                  <option value="fr">Français</option><option value="en">English</option><option value="ar">العربية</option><option value="pt">Português</option><option value="es">Español</option>
                </select>
              </div>
              <div>
                <label className={lab}>Couverture (recommandé)</label>
                <div className="border-2 border-dashed border-slate-200 hover:border-sky-400 rounded-xl p-3 text-center transition">
                  <input type="file" accept="image/*" onChange={(e) => setCover(e.target.files?.[0] || null)} className="w-full text-xs text-slate-500" />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">Les {settings.free_lessons} premières leçons sont gratuites (aperçu). Les suivantes se vendent entre {settings.min_price} et {settings.max_price} jetons. Tu reçois {100 - settings.commission_pct}% de chaque vente.</p>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="flex-1 py-3 bg-slate-100 text-slate-700 font-bold rounded-xl text-sm">Annuler</button>
                <button type="submit" disabled={isCreating} className="flex-1 py-3 bg-sky-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">{isCreating ? 'Création...' : 'Créer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
