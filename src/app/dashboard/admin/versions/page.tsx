'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'

const input = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'
const lab = 'block text-xs font-bold text-slate-600 uppercase mb-1'
const REPO = 'https://github.com/veloptix1/xafearn-app/releases/download'

type Version = { id: string; build: number; version_name: string; apk_url: string; changelog: string; min_build: number; published: boolean; published_at: string | null }

export default function AdminVersionsPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [list, setList] = useState<Version[]>([])

  const [build, setBuild] = useState('')
  const [versionName, setVersionName] = useState('1.0')
  const [apkUrl, setApkUrl] = useState('')
  const [changelog, setChangelog] = useState('')
  const [mandatory, setMandatory] = useState(false)
  const [publish, setPublish] = useState(false)

  const showMsg = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000) }

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_app_versions')
    if (error) return showMsg('Erreur : ' + error.message)
    setList(Array.isArray(data) ? data : [])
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

  const fillUrl = (b: string) => {
    setBuild(b)
    if (b && (!apkUrl || apkUrl.startsWith(REPO))) setApkUrl(`${REPO}/build-${b}/xafearn.apk`)
  }

  const save = async (asPublished: boolean) => {
    const b = parseInt(build || '0', 10)
    if (!b) return showMsg('Indique le numéro de build (affiché dans le résumé du build GitHub).')
    if (mandatory && !asPublished) return showMsg('Une mise à jour obligatoire doit être publiée.')
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_save_app_version', {
      p: {
        build: b, version_name: versionName, apk_url: apkUrl.trim(), changelog,
        min_build: mandatory ? b : 0, published: asPublished,
      },
    })
    setBusy(false)
    if (error || !data?.success) return showMsg('Erreur : ' + (error?.message || data?.error))
    setPublish(false)
    showMsg(asPublished ? 'Version publiée ✅ Les utilisateurs peuvent la télécharger.' : 'Brouillon enregistré (non visible du public).')
    void load()
  }

  const shareLink = async () => {
    const url = `${SITE_URL}/telecharger`
    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title: 'XAFEARN', text: 'Télécharge XAFEARN', url, dialogTitle: 'Partager' })
      return
    } catch { /* hors application */ }
    try {
      if (navigator.share) { await navigator.share({ title: 'XAFEARN', text: 'Télécharge XAFEARN', url }); return }
      await navigator.clipboard.writeText(url)
      showMsg('Lien copié : ' + url)
    } catch { /* annulé */ }
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>

  const published = list.filter((v) => v.published)

  return (
    <main className="min-h-screen bg-slate-50 pb-24">
      <header className="bg-white border-b border-slate-200 px-4 py-4 flex items-center gap-3">
        <Link href="/dashboard/admin" className="text-slate-500 bg-slate-100 p-2 rounded-full">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Admin - Versions</h1>
      </header>

      <div className="p-4 max-w-md mx-auto space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-black text-slate-900">Lien à partager</p>
          <p className="text-[11px] text-slate-500 break-all">{SITE_URL}/telecharger</p>
          <button onClick={shareLink} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl">Partager le lien de téléchargement</button>
          <p className="text-[11px] text-slate-500 leading-relaxed">Ce lien ne change jamais : il affiche toujours la dernière version publiée.</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <p className="text-sm font-black text-slate-900">Nouvelle version</p>
          <ol className="text-[11px] text-slate-600 space-y-1 list-decimal pl-4 leading-relaxed">
            <li>Dans GitHub, onglet <b>Actions</b> : lance <b>Build Android APK</b> avec « publish » <b>décoché</b> (pré-version de test).</li>
            <li>Note le numéro de build affiché dans le résumé. Installe l&apos;APK de test sur ton téléphone et vérifie.</li>
            <li>Relance le build avec « publish » <b>coché</b> pour la version officielle, puis saisis son numéro ici.</li>
          </ol>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lab}>Build</label>
              <input inputMode="numeric" value={build} onChange={(e) => fillUrl(e.target.value.replace(/\D/g, ''))} placeholder="ex : 58" className={input} />
            </div>
            <div>
              <label className={lab}>Version affichée</label>
              <input value={versionName} onChange={(e) => setVersionName(e.target.value)} maxLength={20} className={input} />
            </div>
          </div>
          <div>
            <label className={lab}>Lien de l&apos;APK</label>
            <input value={apkUrl} onChange={(e) => setApkUrl(e.target.value)} placeholder="https://github.com/veloptix1/xafearn-app/releases/download/build-58/xafearn.apk" className={input} />
            <p className="text-[10px] text-slate-500 mt-1">Doit commencer par https://github.com/veloptix1/xafearn-app/releases/ (sinon refusé).</p>
          </div>
          <div>
            <label className={lab}>Nouveautés (affichées aux utilisateurs)</label>
            <textarea value={changelog} onChange={(e) => setChangelog(e.target.value)} rows={4} maxLength={2000} placeholder="Ce qui change dans cette version" className={input} />
          </div>

          <button type="button" onClick={() => setMandatory(!mandatory)} className="w-full flex items-center justify-between gap-3 text-left">
            <span>
              <span className="block text-sm font-bold text-slate-900">Mise à jour obligatoire</span>
              <span className="block text-[11px] text-slate-500">Les utilisateurs sur une version plus ancienne ne pourront plus utiliser l&apos;app avant d&apos;installer celle-ci.</span>
            </span>
            <span className={`shrink-0 w-12 h-7 rounded-full p-1 transition ${mandatory ? 'bg-rose-500' : 'bg-slate-300'}`}>
              <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${mandatory ? 'translate-x-5' : ''}`}></span>
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button disabled={busy} onClick={() => save(false)} className="py-3 bg-white border border-slate-300 text-slate-800 font-bold rounded-xl disabled:opacity-50">Enregistrer</button>
            <button disabled={busy} onClick={() => { if (confirm(mandatory ? 'Publier comme MISE À JOUR OBLIGATOIRE ? Les anciennes versions seront bloquées.' : 'Publier cette version pour tous les utilisateurs ?')) save(true) }} className="py-3 bg-emerald-500 text-white font-black rounded-xl disabled:opacity-50">{busy ? '…' : 'Publier'}</button>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-black text-slate-900 mb-2">Versions ({list.length})</h2>
          {list.length === 0 && <p className="text-sm text-slate-500">Aucune version enregistrée.</p>}
          <div className="space-y-2">
            {list.map((v) => (
              <div key={v.id} className="bg-white border border-slate-200 rounded-2xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm text-slate-900">Build {v.build} · {v.version_name}</p>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${v.published ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{v.published ? 'Publiée' : 'Brouillon'}</span>
                </div>
                {v.min_build > 0 && v.min_build >= v.build && <p className="text-[11px] text-rose-600 font-bold mt-1">Obligatoire</p>}
                <a href={v.apk_url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-sky-600 underline break-all">{v.apk_url}</a>
              </div>
            ))}
          </div>
          {published.length > 0 && <p className="text-[11px] text-slate-500 mt-3">La version affichée au public est la plus haute build publiée : build {published[0].build}.</p>}
        </section>
      </div>

      {toast && <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-full shadow-xl max-w-[90%] text-center">{toast}</div>}
    </main>
  )
}
