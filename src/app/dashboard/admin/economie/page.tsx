'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const lab = 'block text-[11px] font-bold text-slate-600 uppercase mb-1'
const fmt = (n: any) => Number(n || 0).toLocaleString('fr-FR')

export default function AdminEconomiePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [ov, setOv] = useState<any>(null)
  const [settings, setSettings] = useState<Record<string, any>>({})
  const [cagnottes, setCagnottes] = useState<any[]>([])
  const [pool, setPool] = useState<any>({ solde: 0, entrees: 0, sorties: 0, en_attente: 0 })
  const [homePage, setHomePage] = useState<string>('dashboard')
  const [cg, setCg] = useState({ title: '', description: '', entry_jetons: '50', fee_pct: '20', winners_count: '5', winners_share_pct: '80', consolation_title: '', consolation_link: '', consolation_count: '50', ends_at: '' })
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const [o, s, c] = await Promise.all([
      supabase.rpc('admin_economy_overview'),
      supabase.from('economy_settings').select('key, value'),
      supabase.from('cagnottes').select('*').order('created_at', { ascending: false }).limit(20),
    ])
    if (o.data) setOv(o.data)
    const hp = await supabase.rpc('get_app_home')
    if (hp.data) setHomePage(hp.data.page)
    const pl = await supabase.rpc('admin_pool_overview')
    if (pl.data) setPool(pl.data)
    const map: Record<string, any> = {}
    ;(s.data || []).forEach((r: any) => { map[r.key] = r.value })
    setSettings(map)
    setCagnottes(c.data || [])
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: prof } = await supabase.from('profiles').select('role, is_admin').eq('id', session.user.id).single()
      if (!prof || (prof.role !== 'admin' && !prof.is_admin)) return router.replace('/dashboard')
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  async function saveBonus(key: string, patch: any) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_bonus_save', { p: { [key]: patch } })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Bonus enregistré ✅'); void load()
  }

  async function saveHome(page: 'accueil' | 'dashboard') {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_app_home_save', { p_page: page })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    setHomePage(page)
    showMsg('Page d\'ouverture enregistrée ✅')
  }

  async function saveNetwork(patch: any) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_network_save', { p: patch })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages du réseau enregistrés ✅'); void load()
  }

  async function saveModule(key: string, patch: any) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_economy_save', { p_key: key, p: patch })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Réglages enregistrés ✅'); void load()
  }

  async function saveCagnotte() {
    if (!cg.ends_at) return showMsg('Indique la date de fin.')
    setBusy(true)
    const payload = {
      title: cg.title, description: cg.description, entry_jetons: parseInt(cg.entry_jetons, 10), fee_pct: parseInt(cg.fee_pct, 10),
      winners_count: parseInt(cg.winners_count, 10), winners_share_pct: parseInt(cg.winners_share_pct, 10),
      consolation_title: cg.consolation_title, consolation_link: cg.consolation_link, consolation_count: parseInt(cg.consolation_count, 10),
      ends_at: new Date(cg.ends_at).toISOString(),
    }
    const { data, error } = await supabase.rpc('admin_cagnotte_save', { p: payload })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Cagnotte créée (brouillon) ✅'); void load()
  }

  async function setStatus(id: string, status: string) {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_cagnotte_set_status', { p_id: id, p_status: status })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Statut mis à jour ✅'); void load()
  }

  async function draw(id: string) {
    if (!confirm('Tirer les gagnants maintenant ? Les jetons seront versés et la cagnotte sera clôturée.')) return
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_cagnotte_draw', { p_id: id })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(`Tirage fait : ${data.paid_out} jetons versés, ${data.kept_by_app} gardés`); void load()
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const f = settings.formations || {}, m = settings.market || {}, c = settings.cagnotte || {}
  const j = ov?.jetons || {}, fc = ov?.fcfa || {}

  return (
    <main className="min-h-screen bg-slate-50 pb-28">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">←</Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Économie</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        {(ov?.alertes || []).filter(Boolean).map((a: string) => (
          <div key={a} className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs font-bold text-rose-700">⚠️ {a}</div>
        ))}

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-black text-slate-900">Tes gains</p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(fc.frais_market)}</p><p className="text-[10px] text-slate-500 uppercase">Frais Market (FCFA)</p></div>
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(fc.recharges_validees)}</p><p className="text-[10px] text-slate-500 uppercase">Recharges (FCFA)</p></div>
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(j.commissions_formations)}</p><p className="text-[10px] text-slate-500 uppercase">Commissions formations</p></div>
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(j.mises_en_avant)}</p><p className="text-[10px] text-slate-500 uppercase">Mises en avant</p></div>
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(j.entrees_cagnottes)}</p><p className="text-[10px] text-slate-500 uppercase">Entrées cagnottes</p></div>
            <div className="bg-slate-50 rounded-xl p-3"><p className="text-lg font-black">{fmt(j.verse_gagnants)}</p><p className="text-[10px] text-slate-500 uppercase">Versé aux gagnants</p></div>
          </div>
          <p className="text-[11px] text-slate-500">Part distribuée des cagnottes : {j.part_distribuee_pct ?? 0}% de ce qui est encaissé.</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Fonds de récompenses</p>
          <p className="text-[11px] text-slate-500">Chaque bonus est payé depuis ce fonds, alimenté par les activations Premium. Sans fonds, pas de versement.</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 rounded-xl p-2"><p className="text-base font-black">{fmt(pool.solde)}</p><p className="text-[9px] text-slate-500 uppercase">Disponible</p></div>
            <div className="bg-slate-50 rounded-xl p-2"><p className="text-base font-black">{fmt(pool.entrees)}</p><p className="text-[9px] text-slate-500 uppercase">Entrées</p></div>
            <div className="bg-slate-50 rounded-xl p-2"><p className="text-base font-black">{fmt(pool.sorties)}</p><p className="text-[9px] text-slate-500 uppercase">Versé</p></div>
          </div>
          <p className="text-[11px] text-slate-500">Bonus d&apos;inscription en attente de conditions : <b>{pool.en_attente ?? 0}</b></p>
          <label className="flex items-center justify-between text-sm font-bold">Bonus d&apos;inscription actif
            <input type="checkbox" checked={!!(settings.bonus_inscription || {}).enabled} onChange={(e) => saveBonus('bonus_inscription', { enabled: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between text-sm font-bold">Exiger que le filleul soit Premium
            <input type="checkbox" checked={!!(settings.bonus_inscription || {}).require_referee_premium} onChange={(e) => saveBonus('bonus_inscription', { require_referee_premium: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between text-sm font-bold">Exiger un numéro de téléphone
            <input type="checkbox" checked={!!(settings.bonus_inscription || {}).require_referee_phone} onChange={(e) => saveBonus('bonus_inscription', { require_referee_phone: e.target.checked })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={lab}>Montant bonus inscription (FCFA)</label><input defaultValue={(settings.bonus_inscription || {}).amount_fcfa} onBlur={(e) => saveBonus('bonus_inscription', { amount_fcfa: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Bonus quotidien (jetons)</label><input defaultValue={(settings.bonus_daily || {}).coins} onBlur={(e) => saveBonus('bonus_daily', { coins: parseInt(e.target.value, 10) })} className={input} /></div>
          </div>
          <label className="flex items-center justify-between text-sm font-bold">Bonus quotidien actif (Premium)
            <input type="checkbox" checked={!!(settings.bonus_daily || {}).enabled} onChange={(e) => saveBonus('bonus_daily', { enabled: e.target.checked })} />
          </label>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Page d&apos;ouverture de l&apos;app</p>
          <p className="text-[11px] text-slate-500">Ce qui s&apos;affiche à chaque ouverture de l&apos;app pour les membres connectés.</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => saveHome('accueil')} className={`py-3 rounded-xl text-sm font-bold ${homePage === 'accueil' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>Grille des publications</button>
            <button onClick={() => saveHome('dashboard')} className={`py-3 rounded-xl text-sm font-bold ${homePage === 'dashboard' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>Tableau de bord</button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Réseau social</p>
          <label className="flex items-center justify-between text-sm font-bold">Réseau ouvert (publications)
            <input type="checkbox" checked={!!(settings.reseau || {}).enabled} onChange={(e) => saveNetwork({ enabled: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between text-sm font-bold">Cadeaux en jetons entre membres
            <input type="checkbox" checked={!!(settings.reseau_cadeaux || {}).enabled} onChange={(e) => saveNetwork({ gifts_enabled: e.target.checked })} />
          </label>
          <div>
            <label className={lab}>Publications max par jour et par personne</label>
            <input defaultValue={(settings.reseau || {}).max_posts_per_day} onBlur={(e) => saveNetwork({ max_posts_per_day: parseInt(e.target.value, 10) })} className={input} />
          </div>
          <p className="text-[11px] text-slate-500">Fermer le réseau empêche de publier, sans supprimer les publications existantes.</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Jeux et récompenses</p>
          <label className="flex items-center justify-between text-sm font-bold">Roue de la chance (désactivée par défaut)
            <input type="checkbox" checked={!!(settings.roue || {}).enabled} onChange={(e) => saveModule('roue', { enabled: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between text-sm font-bold">Coffres (remplacés par les cagnottes)
            <input type="checkbox" checked={!!(settings.coffres || {}).enabled} onChange={(e) => saveModule('coffres', { enabled: e.target.checked })} />
          </label>
          <p className="text-[11px] text-slate-500">Une fonctionnalité désactivée refuse les actions des membres, sans rien supprimer.</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Formations</p>
          <label className="flex items-center justify-between text-sm font-bold">Création active
            <input type="checkbox" checked={!!f.enabled} onChange={(e) => saveModule('formations', { enabled: e.target.checked })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={lab}>Formations max / personne</label><input defaultValue={f.max_per_user} onBlur={(e) => saveModule('formations', { max_per_user: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Leçons gratuites</label><input defaultValue={f.free_lessons} onBlur={(e) => saveModule('formations', { free_lessons: parseInt(e.target.value, 10) })} className={input} /></div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Market</p>
          <label className="flex items-center justify-between text-sm font-bold">Market ouvert
            <input type="checkbox" checked={!!m.enabled} onChange={(e) => saveModule('market', { enabled: e.target.checked })} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <div><label className={lab}>Annonces gratuites</label><input defaultValue={m.free_listings} onBlur={(e) => saveModule('market', { free_listings: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Mise en avant (jetons)</label><input defaultValue={m.promo_jetons} onBlur={(e) => saveModule('market', { promo_jetons: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Durée (heures)</label><input defaultValue={m.promo_hours} onBlur={(e) => saveModule('market', { promo_hours: parseInt(e.target.value, 10) })} className={input} /></div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Cagnottes</p>
          <label className="flex items-center justify-between text-sm font-bold">Cagnottes actives
            <input type="checkbox" checked={!!c.enabled} onChange={(e) => saveModule('cagnotte', { enabled: e.target.checked })} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <div><label className={lab}>Entrée (jetons)</label><input defaultValue={c.entry_jetons} onBlur={(e) => saveModule('cagnotte', { entry_jetons: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Frais app %</label><input defaultValue={c.fee_pct} onBlur={(e) => saveModule('cagnotte', { fee_pct: parseInt(e.target.value, 10) })} className={input} /></div>
            <div><label className={lab}>Gagnants</label><input defaultValue={c.winners_count} onBlur={(e) => saveModule('cagnotte', { winners_count: parseInt(e.target.value, 10) })} className={input} /></div>
          </div>

          <p className="text-[11px] font-bold text-slate-700 pt-2">Nouvelle cagnotte</p>
          <input value={cg.title} onChange={(e) => setCg({ ...cg, title: e.target.value })} placeholder="Titre" className={input} />
          <textarea value={cg.description} onChange={(e) => setCg({ ...cg, description: e.target.value })} rows={2} placeholder="Description et défi" className={input} />
          <div className="grid grid-cols-2 gap-2">
            <div><label className={lab}>Entrée (jetons)</label><input value={cg.entry_jetons} onChange={(e) => setCg({ ...cg, entry_jetons: e.target.value })} className={input} /></div>
            <div><label className={lab}>Part des gagnants %</label><input value={cg.winners_share_pct} onChange={(e) => setCg({ ...cg, winners_share_pct: e.target.value })} className={input} /></div>
            <div><label className={lab}>Frais app %</label><input value={cg.fee_pct} onChange={(e) => setCg({ ...cg, fee_pct: e.target.value })} className={input} /></div>
            <div><label className={lab}>Nombre de gagnants</label><input value={cg.winners_count} onChange={(e) => setCg({ ...cg, winners_count: e.target.value })} className={input} /></div>
          </div>
          <div><label className={lab}>Fin de la cagnotte</label><input type="datetime-local" value={cg.ends_at} onChange={(e) => setCg({ ...cg, ends_at: e.target.value })} className={input} /></div>
          <p className="text-[11px] font-bold text-slate-700 pt-2">Récompenses des autres participants</p>
          <input value={cg.consolation_title} onChange={(e) => setCg({ ...cg, consolation_title: e.target.value })} placeholder="Ex : Ebook gratuit « Vendre sur Facebook »" className={input} />
          <input value={cg.consolation_link} onChange={(e) => setCg({ ...cg, consolation_link: e.target.value })} placeholder="Lien https:// de la récompense" className={input} />
          <div><label className={lab}>Nombre de récompenses</label><input value={cg.consolation_count} onChange={(e) => setCg({ ...cg, consolation_count: e.target.value })} className={input} /></div>
          <button onClick={saveCagnotte} disabled={busy} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-50">Créer la cagnotte</button>

          <p className="text-[11px] font-bold text-slate-700 pt-3">Cagnottes existantes</p>
          {cagnottes.map((x) => (
            <div key={x.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex justify-between text-sm font-bold"><span className="truncate">{x.title}</span><span className="text-[10px] uppercase text-slate-500">{x.status}</span></div>
              <div className="flex flex-wrap gap-2">
                {x.status === 'draft' && <button onClick={() => setStatus(x.id, 'open')} className="px-3 py-2 bg-emerald-500 text-white text-xs font-bold rounded-lg">Ouvrir</button>}
                {x.status === 'open' && <button onClick={() => setStatus(x.id, 'closed')} className="px-3 py-2 bg-amber-500 text-white text-xs font-bold rounded-lg">Fermer</button>}
                {x.status === 'closed' && <button onClick={() => draw(x.id)} className="px-3 py-2 bg-rose-500 text-white text-xs font-bold rounded-lg">Tirer les gagnants</button>}
                {(x.status === 'draft' || x.status === 'open') && <button onClick={() => setStatus(x.id, 'cancelled')} className="px-3 py-2 bg-slate-200 text-slate-700 text-xs font-bold rounded-lg">Annuler</button>}
              </div>
            </div>
          ))}
        </section>
      </div>
      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
