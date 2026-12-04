'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { STATUS_LABELS, fmtNum } from '@/lib/formations'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const lab = 'block text-xs font-bold text-slate-600 uppercase mb-1'

function Toggle({ value, onChange, text, hint }: { value: boolean; onChange: (v: boolean) => void; text: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className="w-full flex items-center justify-between gap-3 text-left">
      <span>
        <span className="block text-sm font-bold text-slate-900">{text}</span>
        {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
      </span>
      <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${value ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${value ? 'translate-x-5' : ''}`}></span>
      </span>
    </button>
  )
}

type Row = {
  id: string; title: string; cover_url: string | null; category: string | null; is_published: boolean; moderation_status: string
  rejection_reason: string | null; featured: boolean; students_count: number; sales_count: number; total_earnings: number
  rating_avg: number; rating_count: number; commission_pct: number | null; bundle_discount_pct: number | null
  creator_id: string; creator_name: string; lessons: number; created_at: string
}

export default function AdminFormationsPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [tab, setTab] = useState<'review' | 'list' | 'settings' | 'reviews' | 'sales'>('review')

  const [stats, setStats] = useState<any>({})
  const [rows, setRows] = useState<Row[]>([])
  const [sales, setSales] = useState<any[]>([])
  const [reviews, setReviews] = useState<any[]>([])
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [termComm, setTermComm] = useState('')
  const [termBundle, setTermBundle] = useState('')

  // Réglages
  const [enabled, setEnabled] = useState(true)
  const [requireApproval, setRequireApproval] = useState(true)
  const [commission, setCommission] = useState('20')
  const [bundle, setBundle] = useState('15')
  const [freeLessons, setFreeLessons] = useState('2')
  const [minPrice, setMinPrice] = useState('3')
  const [maxPrice, setMaxPrice] = useState('500')
  const [maxVideo, setMaxVideo] = useState('59')
  const [reviewsOn, setReviewsOn] = useState(true)
  const [certsOn, setCertsOn] = useState(true)
  const [notifyStudents, setNotifyStudents] = useState(true)
  const [cats, setCats] = useState('')
  const [title, setTitle] = useState('Formations')
  const [subtitle, setSubtitle] = useState('')

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2800) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_get_formations')
    if (error || !data) { showMsg('Erreur : ' + (error?.message || 'données introuvables')); return }
    const c = data.settings
    setEnabled(c.enabled); setRequireApproval(c.require_approval); setCommission(String(c.commission_pct)); setBundle(String(c.bundle_discount_pct))
    setFreeLessons(String(c.free_lessons)); setMinPrice(String(c.min_price)); setMaxPrice(String(c.max_price)); setMaxVideo(String(c.max_video_minutes))
    setReviewsOn(c.reviews_enabled); setCertsOn(c.certificates_enabled); setNotifyStudents(c.notify_students)
    setCats((c.categories || []).join('\n')); setTitle(c.title); setSubtitle(c.subtitle || '')
    setStats(data.stats || {}); setRows(data.formations || []); setSales(data.recent_sales || [])
  }, [supabase])

  const loadReviews = useCallback(async () => {
    const { data } = await supabase.rpc('admin_list_reviews', { p_limit: 60 })
    setReviews(Array.isArray(data) ? data : [])
  }, [supabase])

  useEffect(() => {
    async function init() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      setIsAdmin(true)
      await load()
      setLoading(false)
    }
    void init()
  }, [supabase, router, load])

  useEffect(() => { if (isAdmin && tab === 'reviews') void loadReviews() }, [isAdmin, tab, loadReviews])

  async function act(id: string | null, action: string, extra: { reason?: string; commission?: number | null; bundle?: number | null; clear?: boolean } = {}, okMsg = 'Fait ✅') {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_formation_action', {
      p_series_id: id, p_action: action, p_reason: extra.reason ?? null,
      p_commission: extra.commission ?? null, p_bundle: extra.bundle ?? null, p_clear: !!extra.clear,
    })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(action === 'approve_all' ? `${data.count} formation(s) validée(s)` : okMsg)
    setReason(''); setOpenId(null)
    void load()
  }

  async function saveSettings() {
    setBusy(true)
    const payload = {
      enabled, require_approval: requireApproval, commission_pct: parseInt(commission || '0', 10), bundle_discount_pct: parseInt(bundle || '0', 10),
      free_lessons: parseInt(freeLessons || '0', 10), min_price: parseInt(minPrice || '0', 10), max_price: parseInt(maxPrice || '1', 10),
      max_video_minutes: parseInt(maxVideo || '1', 10), reviews_enabled: reviewsOn, certificates_enabled: certsOn, notify_students: notifyStudents,
      categories: cats.split('\n').map((x) => x.trim()).filter(Boolean), title, subtitle,
    }
    const { data, error } = await supabase.rpc('admin_save_formation_settings', { p: payload })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages sauvegardés !')
    void load()
  }

  async function hideReview(id: string, hidden: boolean) {
    const { data, error } = await supabase.rpc('admin_hide_review', { p_review_id: id, p_hidden: hidden })
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(hidden ? 'Avis masqué' : 'Avis rétabli')
    void loadReviews(); void load()
  }

  const pending = useMemo(() => rows.filter((r) => r.is_published && r.moderation_status === 'pending'), [rows])
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => !s || r.title.toLowerCase().includes(s) || r.creator_name.toLowerCase().includes(s))
  }, [rows, q])

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin"></div></div>
  if (!isAdmin) return null

  const TABS: [typeof tab, string][] = [['review', `À valider${pending.length ? ` (${pending.length})` : ''}`], ['list', 'Formations'], ['settings', 'Réglages'], ['reviews', 'Avis'], ['sales', 'Ventes']]

  const rowCard = (r: Row, withTools: boolean) => {
    const st = STATUS_LABELS[r.moderation_status] ?? STATUS_LABELS.approved
    const open = openId === r.id
    return (
      <div key={r.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="p-3 flex gap-3 items-center">
          {r.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.cover_url} alt="" className="w-14 h-16 rounded-lg object-cover bg-slate-100" />
          ) : <div className="w-14 h-16 rounded-lg bg-slate-100 flex items-center justify-center text-xl">🎓</div>}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm text-slate-900 truncate">{r.featured && '⭐ '}{r.title}</p>
            <p className="text-[11px] text-slate-500 truncate">{r.creator_name} · {r.category || '—'} · {r.lessons} leçon{r.lessons > 1 ? 's' : ''}</p>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${r.is_published ? st.cls : 'bg-slate-100 text-slate-600'}`}>{r.is_published ? st.label : 'Brouillon'}</span>
              <span className="text-[10px] text-slate-500">👥 {r.students_count} · 🛒 {r.sales_count} · 🪙 {fmtNum(r.total_earnings)}</span>
              {r.rating_count > 0 && <span className="text-[10px] text-slate-500">⭐ {Number(r.rating_avg).toFixed(1)} ({r.rating_count})</span>}
            </div>
          </div>
        </div>

        <div className="px-3 pb-3 flex flex-wrap gap-2">
          <Link href={`/series?f=${r.id}`} className="px-3 py-2 bg-sky-50 text-sky-600 border border-sky-200 rounded-lg text-xs font-bold">👁️ Voir</Link>
          {r.is_published && r.moderation_status === 'pending' && (
            <button disabled={busy} onClick={() => act(r.id, 'approve', {}, 'Formation validée ✅')} className="px-3 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50">Valider</button>
          )}
          {withTools ? (
            <button onClick={() => { setOpenId(open ? null : r.id); setTermComm(r.commission_pct == null ? '' : String(r.commission_pct)); setTermBundle(r.bundle_discount_pct == null ? '' : String(r.bundle_discount_pct)) }} className="px-3 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold">{open ? 'Fermer' : 'Gérer'}</button>
          ) : (
            <button onClick={() => setOpenId(open ? null : r.id)} className="px-3 py-2 bg-rose-50 text-rose-600 border border-rose-200 rounded-lg text-xs font-bold">Refuser…</button>
          )}
        </div>

        {open && (
          <div className="border-t border-slate-100 p-3 space-y-3 bg-slate-50">
            <div>
              <label className={lab}>Motif (affiché au formateur)</label>
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ex : contenu non conforme, promesses mensongères…" className={input} />
              <div className="flex flex-wrap gap-2 mt-2">
                <button disabled={busy} onClick={() => act(r.id, 'reject', { reason }, 'Formation refusée')} className="px-3 py-2 bg-rose-500 text-white rounded-lg text-xs font-bold disabled:opacity-50">Refuser</button>
                {withTools && r.moderation_status !== 'suspended' && <button disabled={busy} onClick={() => act(r.id, 'suspend', { reason }, 'Formation suspendue')} className="px-3 py-2 bg-slate-700 text-white rounded-lg text-xs font-bold disabled:opacity-50">Suspendre</button>}
                {withTools && r.moderation_status === 'suspended' && <button disabled={busy} onClick={() => act(r.id, 'restore', {}, 'Formation rétablie')} className="px-3 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50">Rétablir</button>}
                {withTools && r.moderation_status === 'rejected' && <button disabled={busy} onClick={() => act(r.id, 'approve', {}, 'Formation validée ✅')} className="px-3 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold disabled:opacity-50">Valider quand même</button>}
              </div>
            </div>
            {withTools && (
              <>
                <button disabled={busy} onClick={() => act(r.id, r.featured ? 'unfeature' : 'feature', {}, r.featured ? 'Retirée de la vedette' : 'Mise en vedette ⭐')} className={`w-full py-2.5 rounded-lg text-xs font-bold ${r.featured ? 'bg-amber-100 text-amber-800' : 'bg-amber-400 text-slate-900'}`}>{r.featured ? '⭐ Retirer de la vedette' : '⭐ Mettre en vedette'}</button>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className={lab}>Commission % (vide = défaut)</label><input type="number" min="0" max="90" value={termComm} onChange={(e) => setTermComm(e.target.value)} className={input} /></div>
                  <div><label className={lab}>Remise complète %</label><input type="number" min="0" max="90" value={termBundle} onChange={(e) => setTermBundle(e.target.value)} className={input} /></div>
                </div>
                <div className="flex gap-2">
                  <button disabled={busy} onClick={() => act(r.id, 'terms', { commission: termComm === '' ? null : parseInt(termComm, 10), bundle: termBundle === '' ? null : parseInt(termBundle, 10) }, 'Conditions enregistrées')} className="flex-1 py-2.5 bg-slate-900 text-white rounded-lg text-xs font-bold disabled:opacity-50">Enregistrer</button>
                  <button disabled={busy} onClick={() => act(r.id, 'terms', { clear: true }, 'Retour aux conditions par défaut')} className="flex-1 py-2.5 bg-slate-200 text-slate-700 rounded-lg text-xs font-bold disabled:opacity-50">Valeurs par défaut</button>
                </div>
                <button disabled={busy} onClick={() => { if (confirm(`Supprimer DÉFINITIVEMENT « ${r.title} » avec ses leçons, avis et achats ?`)) void act(r.id, 'delete', {}, 'Formation supprimée') }} className="w-full py-2.5 bg-rose-50 text-rose-600 border border-rose-200 rounded-lg text-xs font-bold">Supprimer la formation</button>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Formations</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {[
            { l: 'Publiées', v: stats.published ?? 0 }, { l: 'À valider', v: stats.pending ?? 0 }, { l: 'Formateurs', v: stats.creators ?? 0 },
            { l: 'Élèves', v: stats.students ?? 0 }, { l: 'Ventes', v: stats.sales ?? 0 }, { l: 'Ta marge (30 j)', v: fmtNum(stats.commission_30d ?? 0) },
          ].map((s) => (
            <div key={s.l} className="bg-white border border-slate-200 rounded-2xl py-3 text-center shadow-sm">
              <p className="text-lg font-black text-slate-900">{s.v}</p>
              <p className="text-[9px] font-bold text-slate-500 uppercase px-1">{s.l}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2">
          Total échangé : <b>{fmtNum(stats.gross ?? 0)}</b> jetons · reversé aux formateurs : <b>{fmtNum(stats.net ?? 0)}</b> · ta commission : <b className="text-emerald-600">{fmtNum(stats.commission ?? 0)}</b>
        </p>

        <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold ${tab === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{label}</button>
          ))}
        </div>

        {tab === 'review' && (
          <div className="space-y-3">
            {pending.length > 1 && (
              <button disabled={busy} onClick={() => { if (confirm(`Valider les ${pending.length} formations en attente sans les relire ?`)) void act(null, 'approve_all') }} className="w-full py-3 bg-emerald-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Tout valider ({pending.length})</button>
            )}
            {pending.length === 0 ? <p className="text-center text-sm text-slate-500 py-10">Rien à valider 🎉</p> : pending.map((r) => rowCard(r, false))}
          </div>
        )}

        {tab === 'list' && (
          <div className="space-y-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une formation ou un formateur…" className={input} />
            {filtered.length === 0 ? <p className="text-center text-sm text-slate-500 py-10">Aucune formation.</p> : filtered.map((r) => rowCard(r, true))}
          </div>
        )}

        {tab === 'settings' && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
            <Toggle value={enabled} onChange={setEnabled} text="Formations activées" hint="Désactivées : la page affiche « indisponible » et les achats sont bloqués." />
            <Toggle value={requireApproval} onChange={setRequireApproval} text="Valider avant publication" hint="Chaque nouvelle formation doit être approuvée par toi pour apparaître." />
            <Toggle value={reviewsOn} onChange={setReviewsOn} text="Avis et notes" />
            <Toggle value={certsOn} onChange={setCertsOn} text="Certificats de réussite" />
            <Toggle value={notifyStudents} onChange={setNotifyStudents} text="Prévenir les élèves d'une nouvelle leçon" hint="Notification push aux élèves et aux favoris." />
            <div className="grid grid-cols-2 gap-3">
              <div><label className={lab}>Ta commission %</label><input type="number" min="0" max="90" value={commission} onChange={(e) => setCommission(e.target.value)} className={input} /></div>
              <div><label className={lab}>Remise formation complète %</label><input type="number" min="0" max="90" value={bundle} onChange={(e) => setBundle(e.target.value)} className={input} /></div>
              <div><label className={lab}>Leçons gratuites</label><input type="number" min="0" max="20" value={freeLessons} onChange={(e) => setFreeLessons(e.target.value)} className={input} /></div>
              <div><label className={lab}>Durée vidéo max (min)</label><input type="number" min="1" value={maxVideo} onChange={(e) => setMaxVideo(e.target.value)} className={input} /></div>
              <div><label className={lab}>Prix min (jetons)</label><input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className={input} /></div>
              <div><label className={lab}>Prix max (jetons)</label><input type="number" min="1" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className={input} /></div>
            </div>
            <p className="text-[11px] text-slate-500">Les changements s&apos;appliquent aux nouveaux achats et aux nouvelles leçons. Les leçons déjà créées gardent leur prix.</p>
            <div><label className={lab}>Catégories (une par ligne)</label><textarea value={cats} onChange={(e) => setCats(e.target.value)} rows={8} className={`${input} resize-none`} /></div>
            <div><label className={lab}>Titre de la page</label><input value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} className={input} /></div>
            <div><label className={lab}>Sous-titre</label><input value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} className={input} /></div>
            <button onClick={saveSettings} disabled={busy} className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl shadow-md disabled:opacity-50 active:scale-95 transition">{busy ? 'Enregistrement...' : 'Sauvegarder les réglages'}</button>
          </div>
        )}

        {tab === 'reviews' && (
          <div className="space-y-2">
            {reviews.length === 0 ? <p className="text-center text-sm text-slate-500 py-10">Aucun avis.</p> : reviews.map((r) => (
              <div key={r.id} className={`bg-white border rounded-xl p-3 ${r.hidden ? 'border-rose-200 opacity-70' : 'border-slate-200'}`}>
                <div className="flex justify-between text-xs"><b className="text-slate-800 truncate">{r.author} → {r.formation}</b><span>{'⭐'.repeat(r.rating)}</span></div>
                {r.comment && <p className="text-sm text-slate-600 mt-1 break-words">{r.comment}</p>}
                <button onClick={() => hideReview(r.id, !r.hidden)} className="mt-2 text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg">{r.hidden ? 'Rétablir' : 'Masquer'}</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'sales' && (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {sales.length === 0 ? <p className="text-center text-sm text-slate-500 py-10">Aucune vente.</p> : sales.map((s, i) => (
              <div key={i} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-800 truncate">{s.title}</p>
                  <p className="text-[11px] text-slate-500">{s.kind === 'bundle' ? 'Formation complète' : 'Leçon'} · {new Date(s.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · payé {fmtNum(s.gross)}</p>
                </div>
                <span className="text-xs font-black text-emerald-600 shrink-0">+{fmtNum(s.commission)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
