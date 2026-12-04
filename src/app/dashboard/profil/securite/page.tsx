'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { getDeviceKey } from '@/lib/device'

type Prefs = {
  security_login_alerts: boolean
  security_new_device: boolean
  security_payment_alerts: boolean
  privacy_profile_public: boolean
  privacy_show_followers: boolean
  privacy_dm: 'everyone' | 'followers' | 'nobody'
}
const DEFAULTS: Prefs = {
  security_login_alerts: true, security_new_device: true, security_payment_alerts: true,
  privacy_profile_public: true, privacy_show_followers: true, privacy_dm: 'everyone',
}

type Device = { device_key: string; label: string; last_seen: string; first_seen: string }
type Event = { label: string; created_at: string; is_new_device: boolean }
type Blocked = { id: string; full_name: string }

const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Switch({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-sky-500' : 'bg-slate-200'}`}>
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden mb-5">
      <h2 className="px-5 pt-4 pb-2 text-xs font-black text-slate-500 uppercase tracking-wider">{title}</h2>
      <div className="px-5 pb-5">{children}</div>
    </section>
  )
}

export default function SecuritePage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS)
  const [devices, setDevices] = useState<Device[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [blocked, setBlocked] = useState<Blocked[]>([])
  const [myKey, setMyKey] = useState('')
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)

  const [pwd, setPwd] = useState('')
  const [pwd2, setPwd2] = useState('')
  const [pwdBusy, setPwdBusy] = useState(false)

  const [mfaFactor, setMfaFactor] = useState<{ id: string } | null>(null)
  const [mfaQr, setMfaQr] = useState<string | null>(null)
  const [mfaSecret, setMfaSecret] = useState<string | null>(null)
  const [mfaEnrollId, setMfaEnrollId] = useState<string | null>(null)
  const [mfaCode, setMfaCode] = useState('')
  const [mfaBusy, setMfaBusy] = useState(false)

  const flash = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3200)
  }

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.replace('/login'); return }
    setMyKey(getDeviceKey())

    const [p, act, blk, f] = await Promise.all([
      supabase.from('profiles').select('security_login_alerts, security_new_device, security_payment_alerts, privacy_profile_public, privacy_show_followers, privacy_dm').eq('id', user.id).single(),
      supabase.rpc('get_security_activity'),
      supabase.rpc('list_my_blocks'),
      supabase.auth.mfa.listFactors(),
    ])
    if (p.data) setPrefs({ ...DEFAULTS, ...(p.data as Partial<Prefs>) })
    if (act.data?.success) { setDevices(act.data.devices || []); setEvents(act.data.events || []) }
    setBlocked(Array.isArray(blk.data) ? blk.data : [])
    const totp = f.data?.totp?.find((x: any) => x.status === 'verified') ?? null
    setMfaFactor(totp ? { id: totp.id } : null)
    setLoading(false)
  }, [supabase, router])

  useEffect(() => { void load() }, [load])

  const save = async (next: Prefs) => {
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { error } = await supabase.from('profiles').update(next).eq('id', user.id)
    setSaving(false)
    if (error) { flash('Enregistrement impossible : ' + error.message, 'error'); await load(); return }
    flash('Réglage enregistré ✅')
  }

  const toggle = (key: 'security_login_alerts' | 'security_new_device' | 'security_payment_alerts' | 'privacy_profile_public' | 'privacy_show_followers') => {
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    void save(next)
  }
  const setDm = (v: Prefs['privacy_dm']) => {
    const next = { ...prefs, privacy_dm: v }
    setPrefs(next)
    void save(next)
  }

  const signOutOthers = async () => {
    if (!confirm('Déconnecter tous les autres appareils ? Ce téléphone reste connecté.')) return
    const { error } = await supabase.auth.signOut({ scope: 'others' })
    if (error) return flash('Action impossible : ' + error.message, 'error')
    flash('Les autres appareils ont été déconnectés ✅')
    await load()
  }

  const unblock = async (id: string) => {
    const { data, error } = await supabase.rpc('toggle_block', { p_user_id: id })
    if (error || !data?.success) return flash('Action impossible.', 'error')
    flash('Compte débloqué ✅')
    await load()
  }

  const changePassword = async () => {
    if (pwd.length < 8) return flash('Le mot de passe doit faire au moins 8 caractères.', 'error')
    if (pwd !== pwd2) return flash('Les deux mots de passe ne sont pas identiques.', 'error')
    setPwdBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pwd })
    setPwdBusy(false)
    if (error) return flash('Changement impossible : ' + error.message, 'error')
    setPwd(''); setPwd2('')
    flash('Mot de passe modifié ✅')
  }

  const startMfa = async () => {
    setMfaBusy(true)
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'XAFEARN' })
    setMfaBusy(false)
    if (error || !data) return flash('Activation impossible : ' + (error?.message ?? 'inconnue') + '. Vérifie que la 2FA TOTP est activée dans Supabase.', 'error')
    setMfaEnrollId(data.id)
    setMfaQr(data.totp.qr_code)
    setMfaSecret(data.totp.secret)
  }
  const confirmMfa = async () => {
    if (!mfaEnrollId || mfaCode.trim().length !== 6) return flash('Entre le code à 6 chiffres de ton application.', 'error')
    setMfaBusy(true)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaEnrollId, code: mfaCode.trim() })
    setMfaBusy(false)
    if (error) return flash('Code incorrect. Réessaie avec le code actuel.', 'error')
    setMfaEnrollId(null); setMfaQr(null); setMfaSecret(null); setMfaCode('')
    flash('Double authentification activée ✅')
    await load()
  }
  const removeMfa = async () => {
    if (!mfaFactor || !confirm('Désactiver la double authentification ?')) return
    setMfaBusy(true)
    const { error } = await supabase.auth.mfa.unenroll({ factorId: mfaFactor.id })
    setMfaBusy(false)
    if (error) return flash('Désactivation impossible : ' + error.message, 'error')
    flash('Double authentification désactivée.')
    await load()
  }

  if (loading) return <div className="min-h-dvh bg-slate-50 flex items-center justify-center text-slate-500">Chargement...</div>

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-5 py-4 sticky top-0 z-50 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/profil" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="text-lg font-black text-slate-900">Sécurité & confidentialité</h1>
      </header>

      {toast && (
        <div className={`fixed left-1/2 -translate-x-1/2 z-[300] px-4 py-2.5 rounded-full text-sm font-bold shadow-xl max-w-[90%] text-center ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`} style={{ top: 'max(env(safe-area-inset-top, 0px), 4.5rem)' }}>{toast.msg}</div>
      )}

      <div className="p-4 max-w-lg mx-auto mt-2">
        <Card title="Alertes de sécurité">
          {([
            ['security_login_alerts', 'Alertes de connexion', 'Une notification à chaque connexion à ton compte.'],
            ['security_new_device', 'Nouvel appareil', 'Une alerte prioritaire quand un appareil inconnu se connecte.'],
            ['security_payment_alerts', 'Alertes de retrait', 'Une notification à chaque demande de retrait.'],
          ] as const).map(([k, t, d]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 last:border-0">
              <div><p className="font-bold text-slate-900 text-sm">{t}</p><p className="text-xs text-slate-500 leading-relaxed">{d}</p></div>
              <Switch on={prefs[k]} onClick={() => toggle(k)} disabled={saving} />
            </div>
          ))}
          <p className="text-[11px] text-slate-500 mt-3">Les alertes arrivent dans tes notifications, et sur ton téléphone si les notifications sont autorisées.</p>
        </Card>

        <Card title="Appareils connectés">
          {devices.length === 0 ? <p className="text-sm text-slate-500">Aucun appareil enregistré.</p> : (
            <ul className="space-y-2">
              {devices.map((d) => (
                <li key={d.device_key} className="flex items-center justify-between gap-3 bg-slate-50 rounded-xl px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{d.label}{d.device_key === myKey && <span className="ml-2 text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">CET APPAREIL</span>}</p>
                    <p className="text-[11px] text-slate-500">Dernière activité : {when(d.last_seen)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button onClick={signOutOthers} className="w-full mt-4 py-3 bg-slate-100 text-slate-800 font-bold rounded-xl active:bg-slate-200 text-sm">Déconnecter les autres appareils</button>

          {events.length > 0 && (
            <>
              <p className="text-xs font-bold text-slate-500 mt-5 mb-2">Dernières connexions</p>
              <ul className="divide-y divide-slate-100">
                {events.slice(0, 8).map((e, i) => (
                  <li key={i} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate">{e.label}</span>
                    <span className="text-slate-500 shrink-0 ml-2">{when(e.created_at)}{e.is_new_device && <span className="ml-1 text-amber-600 font-bold">· nouveau</span>}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card title="Confidentialité">
          <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100">
            <div><p className="font-bold text-slate-900 text-sm">Profil public</p><p className="text-xs text-slate-500">Si désactivé, seuls tes abonnés voient tes publications et tes stats.</p></div>
            <Switch on={prefs.privacy_profile_public} onClick={() => toggle('privacy_profile_public')} disabled={saving} />
          </div>
          <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100">
            <div><p className="font-bold text-slate-900 text-sm">Afficher mes abonnés</p><p className="text-xs text-slate-500">Le nombre d&apos;abonnés est visible sur ton profil.</p></div>
            <Switch on={prefs.privacy_show_followers} onClick={() => toggle('privacy_show_followers')} disabled={saving} />
          </div>
          <div className="py-3">
            <p className="font-bold text-slate-900 text-sm">Qui peut m&apos;écrire ?</p>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {([['everyone', 'Tout le monde'], ['followers', 'Abonnés'], ['nobody', 'Personne']] as const).map(([v, l]) => (
                <button key={v} onClick={() => setDm(v)} className={`py-2 rounded-xl text-xs font-bold transition ${prefs.privacy_dm === v ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-600'}`}>{l}</button>
              ))}
            </div>
          </div>
        </Card>

        <Card title={`Comptes bloqués (${blocked.length})`}>
          {blocked.length === 0 ? <p className="text-sm text-slate-500">Tu n&apos;as bloqué personne.</p> : (
            <ul className="space-y-2">
              {blocked.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 bg-slate-50 rounded-xl px-3 py-2.5">
                  <span className="text-sm font-bold text-slate-800 truncate">{b.full_name}</span>
                  <button onClick={() => unblock(b.id)} className="text-xs font-bold text-sky-600 bg-white border border-sky-200 px-3 py-1.5 rounded-lg">Débloquer</button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Mot de passe">
          <div className="space-y-2">
            <input type="password" autoComplete="new-password" placeholder="Nouveau mot de passe (8 caractères min.)" value={pwd} onChange={(e) => setPwd(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <input type="password" autoComplete="new-password" placeholder="Confirmer le mot de passe" value={pwd2} onChange={(e) => setPwd2(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <button onClick={changePassword} disabled={pwdBusy || !pwd} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-sm disabled:opacity-50">{pwdBusy ? 'Modification…' : 'Changer le mot de passe'}</button>
          </div>
        </Card>

        <Card title="Double authentification">
          {mfaFactor ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-emerald-700 font-bold">✅ Activée sur ce compte</p>
              <button onClick={removeMfa} disabled={mfaBusy} className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg disabled:opacity-50">Désactiver</button>
            </div>
          ) : mfaEnrollId ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">Scanne ce QR code avec Google Authenticator ou une application équivalente, puis entre le code à 6 chiffres.</p>
              {mfaQr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mfaQr} alt="QR code de double authentification" className="w-44 h-44 mx-auto bg-white p-2 rounded-xl border border-slate-200" />
              )}
              {mfaSecret && <p className="text-[11px] text-slate-500 break-all text-center">Clé manuelle : <span className="font-mono">{mfaSecret}</span></p>}
              <input inputMode="numeric" maxLength={6} placeholder="Code à 6 chiffres" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-center text-lg tracking-[0.4em] font-bold outline-none focus:border-sky-500" />
              <button onClick={confirmMfa} disabled={mfaBusy} className="w-full py-3 bg-sky-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Valider et activer</button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">Ajoute un code à usage unique généré par ton téléphone. Même avec ton mot de passe, personne ne pourra entrer sans lui.</p>
              <button onClick={startMfa} disabled={mfaBusy} className="w-full py-3 bg-sky-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">Activer la double authentification</button>
            </div>
          )}
        </Card>

        <p className="text-[11px] text-slate-500 text-center px-4 leading-relaxed">Si tu vois une connexion qui n&apos;est pas la tienne, change ton mot de passe, déconnecte les autres appareils et contacte le support.</p>
      </div>
    </main>
  )
}
