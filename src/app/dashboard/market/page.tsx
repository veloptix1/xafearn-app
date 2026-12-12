'use client'

import MoneyFusionCheckout from '@/components/MoneyFusionCheckout'
import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'

const KINDS = [
  { key: 'website', label: 'Site web', icon: '🌐' },
  { key: 'app', label: 'Application', icon: '📱' },
  { key: 'telegram_channel', label: 'Chaîne Telegram', icon: '📣' },
  { key: 'telegram_group', label: 'Groupe Telegram', icon: '💬' },
  { key: 'whatsapp_channel', label: 'Chaîne WhatsApp', icon: '📢' },
  { key: 'whatsapp_group', label: 'Groupe WhatsApp', icon: '👥' },
  { key: 'other', label: 'Autre', icon: '🧩' },
]
const kindInfo = (k: string) => KINDS.find((x) => x.key === k) ?? { key: k, label: k, icon: '📦' }

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-600' },
  pending: { label: 'En vérification', cls: 'bg-amber-100 text-amber-700' },
  approved: { label: 'Publiée', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Refusée', cls: 'bg-rose-100 text-rose-700' },
  archived: { label: 'Archivée', cls: 'bg-slate-200 text-slate-600' },
}
const ORDER: Record<string, { label: string; cls: string }> = {
  held: { label: 'Fonds bloqués', cls: 'bg-amber-100 text-amber-700' },
  released: { label: 'Réglée', cls: 'bg-emerald-100 text-emerald-700' },
  refunded: { label: 'Remboursée', cls: 'bg-slate-200 text-slate-700' },
  disputed: { label: 'Litige', cls: 'bg-rose-100 text-rose-700' },
}

const fmt = (n: number) => Number(n || 0).toLocaleString('fr-FR')
const REF_KEY = 'xaf_market_ref'
const REF_DAYS = 30

type Listing = {
  id: string; kind: string; title: string; excerpt: string; price_fcfa: number; audience_count: number
  cover: string | null; affiliate_pct: number; sales_count: number; tags: string[]; seller_name: string; promoted?: boolean
}
type Draft = {
  id: string | null; kind: string; title: string; description: string; included: string; price: string; audience: string
  demo: string; images: string[]; tags: string; affiliate: string; whatsapp: string; telegram: string; transfer: string
  status: string
}
const EMPTY: Draft = {
  id: null, kind: 'website', title: '', description: '', included: '', price: '', audience: '0', demo: '', images: [],
  tags: '', affiliate: '0', whatsapp: '', telegram: '', transfer: '', status: 'draft',
}

function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[200] bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto p-5" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.25rem)' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

export default function MarketPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState('')
  const [tab, setTab] = useState<'explore' | 'sell' | 'mine'>('explore')
  const [settings, setSettings] = useState<any>({ premium_required: true, fee_pct: 10, affiliate_max_pct: 30, escrow_hours: 72, enabled: true })
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null)

  // Explorer
  const [items, setItems] = useState<Listing[]>([])
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [sort, setSort] = useState('new')

  // Fiche
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [buying, setBuying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [disputeText, setDisputeText] = useState('')
  const [showDispute, setShowDispute] = useState(false)

  // Vente
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [premiumBlock, setPremiumBlock] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [mine, setMine] = useState<any>({ listings: [], purchases: [], sales: [], affiliate: {} })

  const flash = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setNotice({ text, tone })
    setTimeout(() => setNotice(null), 3500)
  }, [])

  // Lien d'affiliation : #p=<annonce>&r=<affilié>
  useEffect(() => {
    const read = () => {
      const h = new URLSearchParams(window.location.hash.replace('#', ''))
      const p = h.get('p'), r = h.get('r')
      if (p && r) localStorage.setItem(REF_KEY, JSON.stringify({ product: p, affiliate: r, ts: Date.now() }))
      if (p) setOpenId(p)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const refMatch = (listingId: string): string | null => {
    try {
      const raw = localStorage.getItem(REF_KEY)
      if (!raw) return null
      const r = JSON.parse(raw)
      if (r.product !== listingId || Date.now() - r.ts > REF_DAYS * 86400000) return null
      return r.affiliate as string
    } catch { return null }
  }

  const loadExplore = useCallback(async () => {
    const { data } = await supabase.rpc('list_market', { p_kind: kind, p_search: debounced, p_sort: sort, p_limit: 80 })
    setItems(Array.isArray(data) ? data : [])
  }, [supabase, kind, debounced, sort])

  const loadMine = useCallback(async () => {
    const { data } = await supabase.rpc('my_market')
    if (data?.success) {
      setMine(data)
      if (data.settings) setSettings(data.settings)
    }
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      setUserId(session.user.id)
      await loadMine()
      setLoading(false)
    })()
  }, [supabase, router, loadMine])

  useEffect(() => { const t = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(t) }, [search])
  useEffect(() => { if (!loading) void loadExplore() }, [loading, loadExplore])
  useEffect(() => { if (tab === 'mine') void loadMine() }, [tab, loadMine])

  const openDetail = useCallback(async (id: string) => {
    setOpenId(id)
    setDetailLoading(true)
    setShowDispute(false)
    setBuying(false)
    const { data, error } = await supabase.rpc('get_market_listing', { p_id: id })
    setDetailLoading(false)
    if (error || !data?.success) { flash(data?.error || 'Annonce indisponible.', 'err'); setOpenId(null); return }
    setDetail(data)
  }, [supabase, flash])

  const closeDetail = () => { setOpenId(null); setDetail(null); setBuying(false) }

  const [mfNeed, setMfNeed] = useState(0)

  // ─── Achat ───
  const buy = async () => {
    if (!detail || busy) return
    setBusy(true)
    const aff = refMatch(detail.listing.id)
    const { data, error } = await supabase.rpc('buy_listing', { p_id: detail.listing.id, p_affiliate: aff })
    setBusy(false)
    if (error || !data?.success) {
      if (data?.code === 'insufficient_funds') { setMfNeed(Number((detail.listing as any).price_fcfa ?? (detail.listing as any).price ?? 0)); flash('Solde insuffisant. Recharge avec MoneyFusion puis réessaie.', 'err') }
      else flash(data?.error || error?.message || 'Achat impossible.', 'err')
      return
    }
    flash('Achat effectué. Les coordonnées du vendeur sont disponibles ci-dessous. 🎉')
    await openDetail(detail.listing.id)
    void loadMine()
  }

  const confirmReceipt = async () => {
    if (!detail?.my_order || busy) return
    if (!confirm('Confirmer que tu as bien reçu le produit ? Le paiement sera libéré au vendeur.')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('confirm_order', { p_order: detail.my_order.id })
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Action impossible.', 'err')
    flash('Réception confirmée. Merci !')
    await openDetail(detail.listing.id)
    void loadMine()
  }

  const sendDispute = async () => {
    if (!detail?.my_order || busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('open_dispute', { p_order: detail.my_order.id, p_reason: disputeText })
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Litige impossible.', 'err')
    setShowDispute(false); setDisputeText('')
    flash('Litige ouvert. L\'équipe XAFEARN va examiner la commande.')
    await openDetail(detail.listing.id)
  }

  const copyAffiliateLink = async (listingId: string) => {
    const url = `${SITE_URL}/dashboard/market#p=${listingId}&r=${userId}`
    try {
      if (navigator.share) { await navigator.share({ title: 'XAFEARN Market', url }); return }
      await navigator.clipboard.writeText(url)
      flash('Lien d\'affiliation copié. Chaque vente faite avec ce lien te rapporte une commission.')
    } catch { /* partage annulé */ }
  }

  // ─── Vente ───
  const setField = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const uploadImage = async (file: File) => {
    if (draft.images.length >= 6) return flash('6 photos maximum.', 'err')
    if (file.size > 5 * 1024 * 1024) return flash('Photo trop lourde (5 Mo maximum).', 'err')
    setUploading(true)
    const ext = file.name.split('.').pop() || 'jpg'
    const name = `market-${userId}-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('campaign-images').upload(name, file, { contentType: file.type })
    setUploading(false)
    if (error) return flash('Envoi de la photo impossible : ' + error.message, 'err')
    const url = supabase.storage.from('campaign-images').getPublicUrl(name).data.publicUrl
    setDraft((d) => ({ ...d, images: [...d.images, url] }))
  }

  const payloadOf = (d: Draft) => ({
    p_id: d.id,
    p_kind: d.kind,
    p_title: d.title,
    p_description: d.description,
    p_price: parseInt(d.price || '0', 10),
    p_audience: parseInt(d.audience || '0', 10),
    p_included: d.included,
    p_demo_url: d.demo || null,
    p_images: d.images,
    p_tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8),
    p_affiliate_pct: parseInt(d.affiliate || '0', 10),
    p_contact_whatsapp: d.whatsapp || null,
    p_contact_telegram: d.telegram || null,
    p_transfer_info: d.transfer || null,
  })

  const saveDraft = async () => {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('market_save_draft', payloadOf(draft))
    setBusy(false)
    if (error || !data?.success) return flash(data?.error || error?.message || 'Enregistrement impossible.', 'err')
    setDraft((d) => ({ ...d, id: data.id, status: data.status }))
    setPremiumBlock(false)
    flash('Brouillon enregistré ✅ Tu peux le publier quand tu veux.')
    void loadMine()
  }

  // Publier : on enregistre la dernière version, puis le serveur vérifie le Premium
  const publish = async () => {
    if (busy) return
    setBusy(true)
    const save = await supabase.rpc('market_save_draft', payloadOf(draft))
    if (save.error || !save.data?.success) { setBusy(false); return flash(save.data?.error || save.error?.message || 'Vérifie le formulaire.', 'err') }
    const id = save.data.id as string
    setDraft((d) => ({ ...d, id, status: save.data.status }))
    const { data, error } = await supabase.rpc('market_submit', { p_id: id })
    setBusy(false)
    if (!error && data?.success) {
      setPremiumBlock(false)
      flash('Annonce envoyée à la vérification. Tu seras notifié dès qu\'elle est publiée.')
      setDraft({ ...EMPTY }); void loadMine(); return
    }
    if (data?.code === 'premium_required') { setPremiumBlock(true); return }
    flash(data?.error || error?.message || 'Publication impossible.', 'err')
  }

  const editListing = async (id: string) => {
    const { data, error } = await supabase.rpc('market_my_listing', { p_id: id })
    if (error || !data?.success) return flash(data?.error || 'Annonce introuvable.', 'err')
    const l = data.listing
    const s = data.secrets || {}
    setDraft({
      id: l.id, kind: l.kind, title: l.title, description: l.description, included: l.included,
      price: String(l.price_fcfa), audience: String(l.audience_count), demo: l.demo_url || '', images: l.images || [],
      tags: (l.tags || []).join(', '), affiliate: String(l.affiliate_pct), whatsapp: s.whatsapp || '',
      telegram: s.telegram || '', transfer: s.transfer_info || '', status: l.status,
    })
    setPremiumBlock(false)
    closeDetail()
    setTab('sell')
  }

  const submitExisting = async (id: string) => {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('market_submit', { p_id: id })
    setBusy(false)
    if (!error && data?.success) { flash('Envoyée à la vérification ✅'); void loadMine(); return }
    if (data?.code === 'premium_required') { await editListing(id); setPremiumBlock(true); return }
    flash(data?.error || error?.message || 'Publication impossible.', 'err')
  }

  const aff = mine.affiliate || {}

  return (
    <main className="min-h-dvh bg-slate-50 pb-28">
      {notice && (
        <div className={`fixed left-1/2 -translate-x-1/2 z-[400] px-4 py-2.5 rounded-full text-sm font-bold shadow-xl max-w-[92%] text-center ${notice.tone === 'ok' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`} style={{ top: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>{notice.text}</div>
      )}

      <header className="bg-white/95 backdrop-blur border-b border-slate-200 px-4 pb-3 sticky top-0 z-30" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <div className="flex items-center gap-3">
          <Link href="/dashboard" aria-label="Retour" className="w-10 h-10 shrink-0 text-slate-600 bg-slate-100 rounded-full flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-black text-slate-900 leading-tight">Market</h1>
            <p className="text-[11px] text-slate-500 truncate">Sites, applis et communautés à vendre</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          {([['explore', 'Explorer'], ['sell', 'Vendre'], ['mine', 'Mes espaces']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`py-2 rounded-xl text-xs font-bold transition ${tab === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{l}</button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
      ) : !settings.enabled ? (
        <p className="text-center text-sm text-slate-500 py-20 px-6">Le Market est fermé pour le moment.</p>
      ) : tab === 'explore' ? (
        <div className="p-4 max-w-lg mx-auto space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setKind('')} className={`col-span-2 py-2 rounded-xl text-xs font-bold ${kind === '' ? 'bg-sky-500 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>Tout</button>
            {KINDS.map((k) => (
              <button key={k.key} onClick={() => setKind(k.key)} className={`py-2 rounded-xl text-xs font-bold border ${kind === k.key ? 'bg-sky-500 text-white border-sky-500' : 'bg-white text-slate-600 border-slate-200'}`}>{k.icon} {k.label}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher…" className="flex-1 p-3 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="p-3 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700">
              <option value="new">Récents</option>
              <option value="popular">Populaires</option>
              <option value="affiliate">Meilleure commission</option>
              <option value="audience">Plus d&apos;abonnés</option>
              <option value="price_asc">Prix ↑</option>
              <option value="price_desc">Prix ↓</option>
            </select>
          </div>

          {items.some((it) => it.promoted) && (
            <section className="space-y-2">
              <p className="text-xs font-black text-slate-500 uppercase tracking-wider">⭐ À la une</p>
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 snap-x no-scrollbar">
                {items.filter((it) => it.promoted).map((it) => (
                  <button key={`p-${it.id}`} onClick={() => openDetail(it.id)} className="snap-start shrink-0 w-64 rounded-3xl overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 text-white text-left shadow-xl active:scale-[0.98] transition">
                    {it.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.cover} alt="" className="w-full h-32 object-cover" />
                    ) : (
                      <div className="w-full h-32 flex items-center justify-center text-5xl">{kindInfo(it.kind).icon}</div>
                    )}
                    <div className="p-4 space-y-1.5">
                      <p className="text-[10px] font-black text-amber-300 uppercase tracking-wide">{kindInfo(it.kind).label}</p>
                      <p className="font-black leading-snug line-clamp-2">{it.title}</p>
                      <div className="flex items-end justify-between pt-1">
                        <span className="text-xl font-black">{fmt(it.price_fcfa)} F</span>
                        {it.affiliate_pct > 0 && <span className="text-[10px] font-black bg-emerald-400 text-slate-900 px-2 py-1 rounded-full">+{it.affiliate_pct}%</span>}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase tracking-wider">Toutes les annonces</p>
            {items.length === 0 ? (
              <div className="text-center py-14 text-slate-500"><p className="text-5xl mb-3">🛒</p><p className="font-black text-slate-700">Les premières annonces arrivent bientôt</p><p className="text-xs mt-1">Reviens dans quelques instants.</p></div>
            ) : items.map((it) => (
              <button key={it.id} onClick={() => openDetail(it.id)} className="w-full text-left bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md active:scale-[0.99] transition">
                <div className="relative">
                  {it.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.cover} alt="" className="w-full h-44 object-cover bg-slate-100" />
                  ) : (
                    <div className="w-full h-44 flex items-center justify-center text-6xl bg-gradient-to-br from-sky-100 to-indigo-100">{kindInfo(it.kind).icon}</div>
                  )}
                  <div className="absolute top-3 left-3 flex gap-1.5">
                    {it.promoted && <span className="text-[10px] font-black bg-amber-400 text-slate-900 px-2.5 py-1 rounded-full">⭐ À la une</span>}
                    {it.sales_count > 0 && <span className="text-[10px] font-black bg-white/95 text-rose-600 px-2.5 py-1 rounded-full">🔥 {it.sales_count} vente{it.sales_count > 1 ? 's' : ''}</span>}
                  </div>
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-1 rounded-full">{kindInfo(it.kind).icon} {kindInfo(it.kind).label}</span>
                    {it.audience_count > 0 && <span className="text-[11px] font-bold text-slate-500">👥 {fmt(it.audience_count)}</span>}
                  </div>
                  <h3 className="font-black text-slate-900 text-base leading-snug">{it.title}</h3>
                  {it.excerpt && <p className="text-xs text-slate-500 line-clamp-2">{it.excerpt}</p>}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase font-bold">Prix</p>
                      <p className="text-xl font-black text-slate-900">{fmt(it.price_fcfa)} F</p>
                    </div>
                    {it.affiliate_pct > 0 ? (
                      <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">💸 Gagne {it.affiliate_pct}% en partageant</span>
                    ) : (
                      <span className="text-sm font-black text-white bg-slate-900 px-4 py-2 rounded-xl">Voir l&apos;offre</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">Vendu par {it.seller_name}</p>
                </div>
              </button>
            ))}
          </section>
        </div>
      ) : tab === 'sell' ? (
        <div className="p-4 max-w-lg mx-auto space-y-4">
          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3 text-[12px] text-sky-900 leading-relaxed">
            Tu peux tout préparer tranquillement. La publication se fait ensuite en un clic. Tes coordonnées ne sont visibles que par l&apos;acheteur, après achat.
          </div>

          {premiumBlock && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
              <p className="font-black text-amber-900">Ton annonce est prête 🎉</p>
              <p className="text-xs text-amber-900 leading-relaxed">Pour la publier sur le Market, active ton compte. Ton annonce est gardée : tu n&apos;as rien à refaire après l&apos;activation.</p>
              <Link href="/dashboard/activation" className="block text-center w-full py-3 bg-amber-500 text-white font-black rounded-xl">Activer mon compte</Link>
            </div>
          )}

          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase">Ce que tu vends</p>
            <div className="grid grid-cols-2 gap-2">
              {KINDS.map((k) => (
                <button key={k.key} type="button" onClick={() => setField('kind', k.key)} className={`py-2 rounded-xl text-xs font-bold border ${draft.kind === k.key ? 'bg-sky-500 text-white border-sky-500' : 'bg-white text-slate-600 border-slate-200'}`}>{k.icon} {k.label}</button>
              ))}
            </div>
            <input value={draft.title} onChange={(e) => setField('title', e.target.value)} maxLength={80} placeholder="Titre (ex : Canal Telegram finance 20k membres)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <textarea value={draft.description} onChange={(e) => setField('description', e.target.value)} rows={4} maxLength={3000} placeholder="Description détaillée : ce qui est vendu, historique, résultats…" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <textarea value={draft.included} onChange={(e) => setField('included', e.target.value)} rows={3} maxLength={1000} placeholder="Ce qui est inclus (une ligne par élément)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <div className="grid grid-cols-2 gap-2">
              <input inputMode="numeric" value={draft.price} onChange={(e) => setField('price', e.target.value.replace(/\D/g, ''))} placeholder="Prix (FCFA)" className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
              <input inputMode="numeric" value={draft.audience} onChange={(e) => setField('audience', e.target.value.replace(/\D/g, ''))} placeholder="Abonnés / membres" className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            </div>
            <input value={draft.demo} onChange={(e) => setField('demo', e.target.value)} placeholder="Lien de démo (https://…), facultatif" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <input value={draft.tags} onChange={(e) => setField('tags', e.target.value)} placeholder="Mots-clés, séparés par des virgules" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase">Photos ({draft.images.length}/6)</p>
            <div className="grid grid-cols-3 gap-2">
              {draft.images.map((src, i) => (
                <div key={src} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="w-full h-20 object-cover rounded-xl bg-slate-100" />
                  <button type="button" onClick={() => setField('images', draft.images.filter((_, j) => j !== i))} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white text-xs">✕</button>
                </div>
              ))}
              {draft.images.length < 6 && (
                <label className="h-20 border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center text-xs font-bold text-slate-500 cursor-pointer">
                  {uploading ? '…' : '+ Photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage(f); e.target.value = '' }} />
                </label>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase">Affiliation</p>
            <p className="text-[11px] text-slate-500 leading-relaxed">Chaque utilisateur qui partage ton annonce gagne ce pourcentage sur chaque vente. Maximum {settings.affiliate_max_pct}%.</p>
            <input inputMode="numeric" value={draft.affiliate} onChange={(e) => setField('affiliate', e.target.value.replace(/\D/g, ''))} placeholder="Commission d'affiliation (%)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <p className="text-[11px] text-slate-500">Frais XAFEARN : {settings.fee_pct}% · Séquestre : {settings.escrow_hours} h après l&apos;achat</p>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <p className="text-xs font-black text-slate-500 uppercase">Tes coordonnées (privées)</p>
            <p className="text-[11px] text-slate-500">Visibles uniquement par l&apos;acheteur, après son achat. Au moins une obligatoire pour publier.</p>
            <input value={draft.whatsapp} onChange={(e) => setField('whatsapp', e.target.value)} placeholder="WhatsApp (ex : +229 97 00 00 00)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <input value={draft.telegram} onChange={(e) => setField('telegram', e.target.value)} placeholder="Telegram (ex : @tonpseudo)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <textarea value={draft.transfer} onChange={(e) => setField('transfer', e.target.value)} rows={2} maxLength={500} placeholder="Informations de transfert (facultatif)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
          </section>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={saveDraft} disabled={busy} className="py-3.5 bg-white border border-slate-300 text-slate-800 font-black rounded-xl disabled:opacity-50">Enregistrer</button>
            <button onClick={publish} disabled={busy || !draft.title} className="py-3.5 bg-slate-900 text-white font-black rounded-xl disabled:opacity-50">{busy ? '…' : 'Publier'}</button>
          </div>
          {draft.id && <p className="text-[11px] text-center text-slate-500">Brouillon sauvegardé · statut : {STATUS[draft.status]?.label ?? draft.status}</p>}
        </div>
      ) : (
        <div className="p-4 max-w-lg mx-auto space-y-5">
          <section className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-slate-200 rounded-2xl p-3 text-center"><p className="text-lg font-black text-slate-900">{fmt(aff.earned ?? 0)}</p><p className="text-[10px] font-bold text-slate-500 uppercase">Gagné (affil.)</p></div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3 text-center"><p className="text-lg font-black text-amber-600">{fmt(aff.pending ?? 0)}</p><p className="text-[10px] font-bold text-slate-500 uppercase">En attente</p></div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3 text-center"><p className="text-lg font-black text-slate-900">{aff.sales ?? 0}</p><p className="text-[10px] font-bold text-slate-500 uppercase">Ventes affil.</p></div>
          </section>

          <section>
            <h2 className="text-sm font-black text-slate-900 mb-2">Mes annonces</h2>
            {(mine.listings || []).length === 0 ? <p className="text-sm text-slate-500">Aucune annonce.</p> : (
              <div className="space-y-2">
                {mine.listings.map((l: any) => {
                  const st = STATUS[l.status] ?? STATUS.draft
                  return (
                    <div key={l.id} className="bg-white border border-slate-200 rounded-2xl p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-sm text-slate-900 truncate">{kindInfo(l.kind).icon} {l.title}</p>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${st.cls}`}>{st.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">{fmt(l.price_fcfa)} F · {l.sales_count} vente{l.sales_count > 1 ? 's' : ''}{l.affiliate_pct > 0 ? ` · affiliation ${l.affiliate_pct}%` : ''}</p>
                      {l.reject_reason && <p className="text-[11px] text-rose-600 mt-1">Motif : {l.reject_reason}</p>}
                      <div className="flex flex-wrap gap-2 mt-2">
                        <button onClick={() => editListing(l.id)} className="px-3 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-lg">Modifier</button>
                        {(l.status === 'draft' || l.status === 'rejected') && <button onClick={() => submitExisting(l.id)} className="px-3 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Publier</button>}
                        {l.status === 'approved' && <button onClick={() => copyAffiliateLink(l.id)} className="px-3 py-2 bg-emerald-500 text-white text-xs font-bold rounded-lg">🔗 Lien d&apos;affiliation</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-sm font-black text-slate-900 mb-2">Mes achats</h2>
            {(mine.purchases || []).length === 0 ? <p className="text-sm text-slate-500">Aucun achat.</p> : (
              <div className="space-y-2">
                {mine.purchases.map((o: any) => {
                  const st = ORDER[o.status] ?? ORDER.held
                  return (
                    <button key={o.id} onClick={() => openDetail(o.listing_id)} className="w-full text-left bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                      <span className="min-w-0"><span className="block font-bold text-sm text-slate-900 truncate">{o.title}</span><span className="text-[11px] text-slate-500">{fmt(o.price)} F</span></span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${st.cls}`}>{st.label}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-sm font-black text-slate-900 mb-2">Mes ventes</h2>
            {(mine.sales || []).length === 0 ? <p className="text-sm text-slate-500">Aucune vente.</p> : (
              <div className="space-y-2">
                {mine.sales.map((o: any) => {
                  const st = ORDER[o.status] ?? ORDER.held
                  return (
                    <div key={o.id} className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                      <span className="min-w-0"><span className="block font-bold text-sm text-slate-900 truncate">{o.title}</span><span className="text-[11px] text-slate-500">+{fmt(o.seller_amount)} F</span></span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${st.cls}`}>{st.label}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* FICHE PRODUIT */}
      {openId && (
        <Sheet onClose={closeDetail}>
          {detailLoading || !detail ? (
            <div className="flex justify-center py-16"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
          ) : (
            <div className="space-y-4">
              {detail.listing.images?.[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={detail.listing.images[0]} alt="" className="w-full h-48 object-cover rounded-2xl bg-slate-100" />
              )}
              <div>
                <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{kindInfo(detail.listing.kind).icon} {kindInfo(detail.listing.kind).label}</span>
                <h2 className="text-xl font-black text-slate-900 mt-2 leading-snug">{detail.listing.title}</h2>
                <p className="text-2xl font-black text-slate-900 mt-1">{fmt(detail.listing.price_fcfa)} F</p>
                <p className="text-xs text-slate-500 mt-1">{detail.listing.audience_count > 0 ? `👥 ${fmt(detail.listing.audience_count)} · ` : ''}{detail.listing.sales_count} vente{detail.listing.sales_count > 1 ? 's' : ''}</p>
              </div>

              {detail.is_owner && detail.listing.status !== 'approved' && (
                <p className={`text-xs font-bold rounded-xl px-3 py-2 ${STATUS[detail.listing.status]?.cls ?? ''}`}>Statut : {STATUS[detail.listing.status]?.label ?? detail.listing.status}{detail.listing.reject_reason ? ` · ${detail.listing.reject_reason}` : ''}</p>
              )}

              {detail.listing.description && <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{detail.listing.description}</p>}
              {detail.listing.included && (
                <div className="bg-slate-50 rounded-2xl p-3">
                  <p className="text-xs font-black text-slate-500 uppercase mb-1">Inclus</p>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">{detail.listing.included}</p>
                </div>
              )}
              {detail.listing.demo_url && <a href={detail.listing.demo_url} target="_blank" rel="noopener noreferrer" className="block text-center py-2.5 rounded-xl bg-sky-50 text-sky-700 text-sm font-bold border border-sky-200">Voir la démo</a>}

              {detail.listing.affiliate_pct > 0 && detail.listing.status === 'approved' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 space-y-2">
                  <p className="text-sm font-black text-emerald-800">💸 Gagne {detail.listing.affiliate_pct}% en partageant</p>
                  <p className="text-[11px] text-emerald-900 leading-relaxed">Partage ton lien : chaque vente faite avec ton lien te rapporte {detail.listing.affiliate_pct}% du prix.</p>
                  <button onClick={() => copyAffiliateLink(detail.listing.id)} className="w-full py-2.5 bg-emerald-500 text-white text-sm font-black rounded-xl">Obtenir mon lien</button>
                </div>
              )}

              {detail.contacts && (
                <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2">
                  <p className="text-sm font-black">Contacter le vendeur</p>
                  {detail.contacts.whatsapp && <a href={`https://wa.me/${String(detail.contacts.whatsapp).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="block text-center py-2.5 rounded-xl bg-emerald-500 font-bold text-sm">WhatsApp</a>}
                  {detail.contacts.telegram && <a href={`https://t.me/${String(detail.contacts.telegram).replace(/^@/, '')}`} target="_blank" rel="noopener noreferrer" className="block text-center py-2.5 rounded-xl bg-sky-500 font-bold text-sm">Telegram</a>}
                  {detail.contacts.transfer_info && <p className="text-xs text-slate-300 whitespace-pre-wrap">{detail.contacts.transfer_info}</p>}
                </div>
              )}

              {detail.my_order && (
                <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-black text-slate-900">Ta commande</p>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${(ORDER[detail.my_order.status] ?? ORDER.held).cls}`}>{(ORDER[detail.my_order.status] ?? ORDER.held).label}</span>
                  </div>
                  {detail.my_order.status === 'held' && (
                    <>
                      <p className="text-[11px] text-slate-600 leading-relaxed">Ton paiement est sécurisé. Confirme la réception une fois le produit livré. Sans action de ta part, il sera libéré au vendeur automatiquement le {new Date(detail.my_order.held_until).toLocaleString('fr-FR')}.</p>
                      <button onClick={confirmReceipt} disabled={busy} className="w-full py-3 bg-emerald-500 text-white font-black rounded-xl disabled:opacity-50">✓ J&apos;ai bien reçu</button>
                      {!showDispute ? (
                        <button onClick={() => setShowDispute(true)} className="w-full py-2.5 bg-rose-50 text-rose-600 border border-rose-200 font-bold text-sm rounded-xl">Signaler un problème</button>
                      ) : (
                        <div className="space-y-2">
                          <textarea value={disputeText} onChange={(e) => setDisputeText(e.target.value)} rows={3} maxLength={500} placeholder="Explique le problème (10 caractères minimum)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none" />
                          <button onClick={sendDispute} disabled={busy || disputeText.trim().length < 10} className="w-full py-2.5 bg-rose-500 text-white font-bold text-sm rounded-xl disabled:opacity-50">Ouvrir le litige</button>
                        </div>
                      )}
                    </>
                  )}
                  {detail.my_order.status === 'disputed' && <p className="text-[11px] text-rose-700">Litige en cours : l&apos;équipe XAFEARN examine la commande.</p>}
                  {detail.my_order.status === 'released' && <p className="text-[11px] text-emerald-700">Commande réglée. Merci pour ta confiance !</p>}
                  {detail.my_order.status === 'refunded' && <p className="text-[11px] text-slate-700">Commande remboursée sur ton solde.</p>}
                </div>
              )}

              {!detail.is_owner && detail.listing.status === 'approved' && !detail.my_order && (
                !buying ? (
                  <button onClick={() => setBuying(true)} className="w-full py-3.5 bg-slate-900 text-white font-black rounded-xl">Acheter · {fmt(detail.listing.price_fcfa)} F</button>
                ) : (
                  <div className="bg-slate-50 rounded-2xl p-4 space-y-3">
                    <p className="text-sm text-slate-700">Le montant sera bloqué jusqu&apos;à ce que tu confirmes la réception (ou {settings.escrow_hours} h maximum).</p>
                    <button onClick={buy} disabled={busy} className="w-full py-3 bg-emerald-500 text-white font-black rounded-xl disabled:opacity-50">{busy ? 'Paiement…' : `Payer ${fmt(detail.listing.price_fcfa)} F`}</button>
                    {mfNeed > 0 && <MoneyFusionCheckout kind="recharge" amount={mfNeed} label={`Recharger ${mfNeed.toLocaleString('fr-FR')} F avec MoneyFusion`} />}
                    <button onClick={() => setBuying(false)} className="w-full py-2.5 text-slate-600 font-bold text-sm">Annuler</button>
                  </div>
                )
              )}

              {detail.is_owner && (
                <button onClick={() => editListing(detail.listing.id)} className="w-full py-3 bg-slate-100 text-slate-800 font-bold rounded-xl">Modifier l&apos;annonce</button>
              )}
            </div>
          )}
        </Sheet>
      )}
    </main>
  )
}
