'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { uploadVideoToCloudinary } from '@/lib/cloudinary'

const TYPES = [
  { key: 'preuves_refusees', label: 'Preuves refusées', desc: 'Preuves de tâches refusées' },
  { key: 'taches_terminees', label: 'Tâches terminées', desc: 'Tâches expirées ou archivées, sans aucune preuve' },
  { key: 'formations_refusees', label: 'Formations refusées', desc: 'Formations refusées, sans vente' },
  { key: 'annonces_refusees', label: 'Annonces Market refusées', desc: 'Annonces refusées ou archivées, sans vente' },
]

export default function AdminSuppressionPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [days, setDays] = useState('0')
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [notifOn, setNotifOn] = useState(true)
  const [notifDays, setNotifDays] = useState('30')
  const [toast, setToast] = useState<string | null>(null)
  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3500) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_purge_preview', { p_days: parseInt(days || '0', 10) })
    if (error) return showMsg('Erreur : ' + error.message)
    setCounts(data || {})
    const { data: cfg } = await supabase.from('economy_settings').select('value').eq('key', 'reseau_notif').maybeSingle()
    if (cfg?.value) { setNotifOn(!!cfg.value.enabled); setNotifDays(String(cfg.value.active_days ?? 30)) }
  }, [supabase, days])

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

  async function migrateNetworkVideos() {
    if (!confirm('Migrer les vidéos du réseau vers Cloudinary ? Les publications sont conservées ; seul le lien change, puis l\'ancien fichier est supprimé.')) return
    setBusy(true)
    let done = 0
    const failed: string[] = []
    for (let round = 0; round < 500; round++) {
      const { data: list, error } = await supabase.rpc('admin_video_migration_batch', { p_limit: 5, p_exclude: failed })
      if (error) { setBusy(false); return showMsg('Erreur : ' + error.message) }
      const items: { id: string; url: string; path: string }[] = Array.isArray(list) ? list : []
      if (items.length === 0) break
      for (const it of items) {
        try {
          const res = await fetch(it.url)
          if (!res.ok) throw new Error('téléchargement')
          const blob = await res.blob()
          const file = new File([blob], `${it.id}.mp4`, { type: blob.type || 'video/mp4' })
          const newUrl = await uploadVideoToCloudinary(file)
          const { data: saved } = await supabase.rpc('admin_video_migration_save', { p_id: it.id, p_url: newUrl })
          if (!saved?.success) throw new Error('enregistrement')
          await supabase.storage.from('campaign-images').remove([it.path])
          done++
        } catch {
          failed.push(it.id)
        }
      }
    }
    setBusy(false)
    showMsg(`${done} vidéo(s) migrée(s)${failed.length ? `, ${failed.length} en échec` : ''}`)
    void load()
  }

  async function freeOrphans() {
    if (!confirm('Supprimer les fichiers vidéo qui ne sont liés à aucune preuve ? Les preuves validées ne sont jamais touchées.')) return
    setBusy(true)
    let total = 0
    for (let round = 0; round < 50; round++) {
      const { data: list, error: e1 } = await supabase.rpc('admin_storage_orphans')
      if (e1) { setBusy(false); return showMsg('Erreur : ' + e1.message) }
      const names: string[] = Array.isArray(list) ? list : []
      if (names.length === 0) break
      const { data: removed, error } = await supabase.storage.from('proof-videos').remove(names)
      if (error) { setBusy(false); return showMsg('Suppression impossible : ' + error.message + ' (' + total + ' supprimés)') }
      // Seuls les fichiers réellement supprimés comptent
      const done = Array.isArray(removed) ? removed.length : 0
      if (done === 0) { setBusy(false); return showMsg('Aucun fichier supprimé : droits de stockage insuffisants (' + total + ' supprimés).') }
      total += done
    }
    setBusy(false)
    showMsg(total > 0 ? `${total} fichier(s) orphelin(s) supprimé(s)` : 'Aucun fichier orphelin')
    void load()
  }

  async function freeStorage() {
    const d = parseInt(days || '2', 10)
    const { data: list, error: e1 } = await supabase.rpc('admin_storage_candidates', { p_days: d })
    if (e1) return showMsg('Erreur : ' + e1.message)
    const items: { id: string; path: string }[] = Array.isArray(list) ? list : []
    if (items.length === 0) return showMsg('Aucune preuve refusée à libérer.')
    if (!confirm(`Supprimer définitivement ${items.length} vidéo(s) de preuves refusées de plus de ${d} jour(s) ? Les lignes correspondantes seront retirées.`)) return
    setBusy(true)
    let removed = 0
    for (let i = 0; i < items.length; i += 100) {
      const chunk = items.slice(i, i + 100).map((x) => x.path).filter(Boolean)
      const { data, error } = await supabase.storage.from('proof-videos').remove(chunk)
      if (error) { setBusy(false); return showMsg('Suppression des fichiers impossible : ' + error.message) }
      removed += Array.isArray(data) ? data.length : 0
    }
    const { data: purge, error: e2 } = await supabase.rpc('admin_purge', { p_kind: 'preuves_refusees', p_days: d })
    setBusy(false)
    if (e2 || !purge?.success) return showMsg('Fichiers supprimés, lignes non retirées : ' + (e2?.message || purge?.error))
    showMsg(`${removed} fichier(s) supprimé(s), stockage libéré`)
    void load()
  }

  async function purge(key: string, label: string) {
    const n = counts[key] ?? 0
    if (n === 0) return showMsg('Rien à supprimer pour ce type.')
    const typed = prompt(`Suppression DÉFINITIVE de ${n} élément(s) : ${label}.\nAucune récupération possible. Les comptes, soldes et transactions ne sont pas concernés.\n\nÉcris SUPPRIMER pour confirmer :`)
    if (typed !== 'SUPPRIMER') return showMsg('Suppression annulée.')
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_purge', { p_kind: key, p_days: parseInt(days || '0', 10) })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg(`${data.deleted} élément(s) supprimé(s) définitivement`)
    void load()
  }

  async function saveNotif() {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_notif_save', { p: { enabled: notifOn, active_days: parseInt(notifDays || '30', 10) } })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    showMsg('Notifications enregistrées')
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 w-10 h-10 rounded-full flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Contenus</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[12px] text-amber-900 leading-relaxed">
          La suppression efface définitivement les <b>contenus</b> ci-dessous. Les comptes, soldes, transactions, paiements et bonus ne sont jamais supprimés depuis cet écran.
        </div>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Supprimer les contenus plus vieux que</p>
          <div className="flex items-center gap-2">
            <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} className="w-24 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-center outline-none focus:border-sky-500" />
            <span className="text-sm text-slate-600">jours (0 = tout)</span>
            <button onClick={load} className="ml-auto px-3 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-lg">Actualiser</button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-black text-slate-900">Libérer le stockage</p>
          <p className="text-[11px] text-slate-500">Supprime les vidéos des preuves refusées plus anciennes que le délai ci-dessus, et retire leurs lignes.</p>
          <button onClick={freeStorage} disabled={busy} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-50">Libérer le stockage</button>
          <button onClick={freeOrphans} disabled={busy} className="w-full py-3 bg-rose-500 text-white font-bold rounded-xl disabled:opacity-50">Supprimer les fichiers orphelins</button>
          <button onClick={migrateNetworkVideos} disabled={busy} className="w-full py-3 bg-sky-600 text-white font-bold rounded-xl disabled:opacity-50">Migrer les vidéos du réseau vers Cloudinary</button>
        </section>

        {TYPES.map((t) => (
          <section key={t.key} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-black text-sm text-slate-900">{t.label}</p>
              <p className="text-[11px] text-slate-500">{t.desc}</p>
              <p className="text-xs font-bold text-slate-700 mt-1">{counts[t.key] ?? 0} élément(s)</p>
            </div>
            <button disabled={busy || !(counts[t.key] > 0)} onClick={() => purge(t.key, t.label)} className="shrink-0 px-3 py-2.5 bg-rose-500 text-white text-xs font-bold rounded-xl disabled:opacity-40">Supprimer</button>
          </section>
        ))}

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Notifications des nouvelles publications</p>
          <button type="button" onClick={() => setNotifOn(!notifOn)} className="w-full flex items-center justify-between gap-3 text-left">
            <span className="text-sm font-bold text-slate-900">Notifier les membres à chaque publication</span>
            <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${notifOn ? 'bg-emerald-500' : 'bg-slate-300'}`}><span className={`block w-5 h-5 bg-white rounded-full shadow transition ${notifOn ? 'translate-x-5' : ''}`} /></span>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600">Membres actifs depuis</span>
            <input inputMode="numeric" value={notifDays} onChange={(e) => setNotifDays(e.target.value.replace(/\D/g, ''))} className="w-20 p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-center outline-none focus:border-sky-500" />
            <span className="text-sm text-slate-600">jours</span>
          </div>
          <p className="text-[11px] text-slate-500">Un même auteur ne déclenche une notification qu&apos;une fois toutes les 10 minutes.</p>
          <button onClick={saveNotif} disabled={busy} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl disabled:opacity-50">Enregistrer</button>
        </section>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
