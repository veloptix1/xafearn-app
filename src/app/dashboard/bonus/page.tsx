'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Share } from '@capacitor/share'
import { createClient } from '@/lib/supabase/client'
import PageHeader from '@/components/PageHeader'
import { SITE_URL } from '@/lib/config'

const PAYS = [
  { code: 'CM', nom: 'Cameroun', operateurs: ['Orange Money', 'MTN Mobile Money'] },
  { code: 'CI', nom: "Côte d'Ivoire", operateurs: ['Orange Money', 'MTN', 'Moov', 'Wave'] },
  { code: 'SN', nom: 'Sénégal', operateurs: ['Orange Money', 'Wave', 'Free Money'] },
  { code: 'BF', nom: 'Burkina Faso', operateurs: ['Orange Money', 'Moov'] },
  { code: 'ML', nom: 'Mali', operateurs: ['Orange Money', 'Moov'] },
  { code: 'BJ', nom: 'Bénin', operateurs: ['MTN', 'Moov', 'Celtiis'] },
  { code: 'TG', nom: 'Togo', operateurs: ['T-Money', 'Moov'] },
  { code: 'NE', nom: 'Niger', operateurs: ['Airtel', 'Orange', 'Moov'] },
  { code: 'GA', nom: 'Gabon', operateurs: ['Airtel', 'Moov'] },
  { code: 'CG', nom: 'Congo', operateurs: ['Airtel', 'MTN'] },
  { code: 'CD', nom: 'RD Congo', operateurs: ['Airtel', 'Orange', 'M-Pesa'] },
  { code: 'GN', nom: 'Guinée', operateurs: ['Orange', 'MTN'] },
]

type Profile = { id: string; full_name: string | null; referral_code: string | null; is_premium: boolean | null }
type Conditions = {
  available_earnings: number
  min_withdrawal: number
  can_withdraw: boolean
  tasks_done: number
  required_tasks: number
  active_refs: number
  required_refs: number
  phone_set: boolean
  email_verified: boolean
}
type BonusSettings = { reward: number; fee: number; holdDays: number }

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')

/** Accepte un objet ou un tableau d'un seul objet, et transforme tout en nombres sûrs. */
function normalizeConditions(raw: unknown): Conditions | null {
  const c = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null
  if (!c || typeof c !== 'object') return null
  return {
    available_earnings: Number(c.available_earnings) || 0,
    min_withdrawal: Number(c.min_withdrawal) || 0,
    can_withdraw: !!c.can_withdraw,
    tasks_done: Number(c.tasks_done) || 0,
    required_tasks: Number(c.required_tasks) || 0,
    active_refs: Number(c.active_refs) || 0,
    required_refs: Number(c.required_refs) || 0,
    phone_set: !!c.phone_set,
    email_verified: !!c.email_verified,
  }
}

export default function BonusPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [conditions, setConditions] = useState<Conditions | null>(null)
  const [totalInvites, setTotalInvites] = useState(0)
  const [pendingEarnings, setPendingEarnings] = useState(0)
  const [settings, setSettings] = useState<BonusSettings>({ reward: 100, fee: 10, holdDays: 7 })
  const [copied, setCopied] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [isRequesting, setIsRequesting] = useState(false)
  const [showWithdrawModal, setShowWithdrawModal] = useState(false)
  const [showConditionsModal, setShowConditionsModal] = useState(false)
  const [form, setForm] = useState({ country: 'CM', operator: 'Orange Money', phone: '', fullName: '', amount: '' })

  const flash = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(async () => {
    setLoadError(null)
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) {
      router.replace('/login')
      return
    }
    const uid = session.user.id

    const [profRes, condRes, invitesRes, pendingRes, settingsRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, referral_code, is_premium').eq('id', uid).single(),
      supabase.rpc('check_bonus_conditions', { p_user_id: uid }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('referred_by', uid),
      supabase.from('bonus_earnings').select('amount').eq('referrer_id', uid).eq('status', 'pending'),
      supabase.from('app_settings').select('key, value').in('key', ['bonus_referral_reward', 'bonus_withdrawal_fee', 'bonus_hold_days']),
    ])

    if (profRes.data) setProfile(profRes.data as Profile)

    if (condRes.error) {
      setLoadError(`Impossible de lire ton solde bonus (${condRes.error.message}).`)
    } else {
      const c = normalizeConditions(condRes.data)
      if (!c) setLoadError('Ton solde bonus est momentanément indisponible.')
      setConditions(c)
    }

    setTotalInvites(invitesRes.count || 0)
    setPendingEarnings((pendingRes.data || []).reduce((sum, e) => sum + Number(e.amount || 0), 0))

    const map = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]))
    setSettings({
      reward: Number(map.bonus_referral_reward) || 100,
      fee: map.bonus_withdrawal_fee !== undefined && map.bonus_withdrawal_fee !== '' ? Number(map.bonus_withdrawal_fee) : 10,
      holdDays: Number(map.bonus_hold_days) || 7,
    })
    setLoading(false)
  }, [supabase, router])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const referralLink = profile?.referral_code ? `${SITE_URL}/signup?ref=${profile.referral_code}` : ''

  const copyLink = async () => {
    if (!referralLink) return
    try {
      await navigator.clipboard.writeText(referralLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      flash('Copie impossible. Utilise le bouton Partager.')
    }
  }

  const shareLink = async () => {
    if (!referralLink) return
    try {
      await Share.share({
        title: 'Rejoins-moi sur XAFEARN',
        text: "Gagne de l'argent en ligne avec XAFEARN. Inscris-toi avec mon lien :",
        url: referralLink,
        dialogTitle: 'Partager mon lien',
      })
    } catch {
      // fenêtre de partage fermée
    }
  }

  const available = conditions?.available_earnings ?? 0
  const minWithdrawal = conditions?.min_withdrawal ?? 0
  const progress = minWithdrawal > 0 ? Math.min((available / minWithdrawal) * 100, 100) : 0
  const remaining = Math.max(minWithdrawal - available, 0)
  const currentCountry = PAYS.find((p) => p.code === form.country) || PAYS[0]
  const amountNum = parseFloat(form.amount) || 0
  const net = amountNum * (1 - settings.fee / 100)

  const handleWithdrawClick = () => {
    if (!conditions) return flash('Ton solde bonus est indisponible. Réessaie.')
    if (available < minWithdrawal || available <= 0) {
      return flash(`Il te manque ${fmt(remaining)} F pour retirer.`)
    }
    setForm((f) => ({ ...f, amount: String(available) }))
    setShowWithdrawModal(true)
  }

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!conditions || !profile) return

    if (!conditions.can_withdraw) {
      setShowWithdrawModal(false)
      setShowConditionsModal(true)
      return
    }
    const phone = form.phone.replace(/\s/g, '')
    if (!/^\+?[0-9]{8,15}$/.test(phone)) return flash('Numéro de téléphone invalide.')
    if (form.fullName.trim().length < 2) return flash('Entre le nom du titulaire du compte.')
    if (amountNum < minWithdrawal) return flash(`Le minimum est de ${fmt(minWithdrawal)} F.`)
    if (amountNum > available) return flash('Montant supérieur à ton solde bonus.')

    setIsRequesting(true)
    // Retrait direct vers le Mobile Money : le solde bonus reste séparé du solde principal
    const { data, error } = await supabase.rpc('process_bonus_withdrawal', {
      p_user_id: profile.id,
      p_amount: amountNum,
      p_country: form.country,
      p_operator: form.operator,
      p_phone: phone,
      p_full_name: form.fullName.trim(),
    })
    setIsRequesting(false)

    const result = (Array.isArray(data) ? data[0] : data) as { success?: boolean; net_amount?: number; reason?: string; error?: string } | null
    if (error) return flash('Erreur : ' + error.message)
    if (!result?.success) return flash(result?.reason || result?.error || 'Demande refusée.')

    flash(`Demande envoyée ! Tu recevras ${fmt(Number(result.net_amount) || net)} F sous 72h.`)
    setShowWithdrawModal(false)
    await load() // le solde bonus se met à jour tout de suite
  }

  if (loading)
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-emerald-200 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    )

  // Le bonus parrainage gratuit est réservé aux membres Premium
  if (profile && !profile.is_premium)
    return (
      <main className="min-h-dvh bg-slate-50">
        <PageHeader title="Bonus parrainage" backHref="/dashboard" />
        <div className="max-w-sm mx-auto text-center px-6 pt-16">
          <div className="w-20 h-20 mx-auto bg-amber-100 rounded-3xl flex items-center justify-center text-4xl mb-5">🔒</div>
          <h2 className="text-2xl font-black text-slate-900 mb-2">Réservé aux membres Premium</h2>
          <p className="text-sm text-slate-500 mb-6">Le bonus parrainage gratuit est réservé aux comptes Premium. Active ton compte pour gagner de l&apos;argent à chaque filleul.</p>
          <Link href="/dashboard/activation" className="block w-full py-4 bg-slate-900 text-white font-bold rounded-xl">Devenir Premium</Link>
        </div>
      </main>
    )

  const conditionRow = (ok: boolean, title: string, sub?: string) => (
    <div className={`flex items-center gap-3 p-3 rounded-xl border ${ok ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
      <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${ok ? 'bg-emerald-500 text-white' : 'bg-slate-300 text-slate-600'}`}>{ok ? '✓' : '!'}</div>
      <div className="flex-1">
        <p className="text-xs font-bold text-slate-900">{title}</p>
        {sub && <p className="text-[10px] text-slate-500">{sub}</p>}
      </div>
    </div>
  )

  return (
    <main className="min-h-dvh bg-slate-50 pb-6">
      <PageHeader title="Bonus parrainage" backHref="/dashboard" />

      <div className="p-4 max-w-md mx-auto space-y-4 mt-2">
        {loadError && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-2xl p-4 flex items-center gap-3">
            <span className="flex-1">{loadError}</span>
            <button onClick={() => void load()} className="shrink-0 px-3 py-2 bg-red-600 text-white rounded-lg font-bold">Réessayer</button>
          </div>
        )}

        {/* SOLDE BONUS */}
        <div className="bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 rounded-[2rem] p-6 text-white shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl translate-x-16 -translate-y-16" />
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-2 h-2 bg-emerald-300 rounded-full animate-pulse" />
              <p className="text-xs font-bold text-emerald-100 uppercase tracking-wider">Solde Bonus</p>
            </div>
            <div className="flex items-baseline gap-2 mb-1">
              <p className="text-5xl font-black">{fmt(available)}</p>
              <p className="text-lg font-bold text-emerald-200">FCFA</p>
            </div>
            <p className="text-[11px] text-emerald-100 mb-4">Séparé de ton solde principal : il se retire à part.</p>
            <div className="mb-2">
              <div className="flex justify-between text-[10px] font-bold text-emerald-100 mb-1">
                <span>Objectif de retrait</span>
                <span>{fmt(minWithdrawal)} F</span>
              </div>
              <div className="w-full h-3 bg-black/20 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-yellow-300 to-emerald-200 rounded-full transition-all duration-1000" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <p className="text-[11px] font-medium text-emerald-100">{remaining > 0 ? `Encore ${fmt(remaining)} F pour débloquer le retrait` : 'Retrait débloqué !'}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <p className="text-[10px] font-bold text-slate-500 uppercase">Invités</p>
            <p className="text-xl font-black text-slate-900">{totalInvites}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <p className="text-[10px] font-bold text-slate-500 uppercase">En attente</p>
            <p className="text-xl font-black text-slate-900">{fmt(pendingEarnings)} F</p>
            <p className="text-[10px] text-slate-400">disponible après {settings.holdDays} jours</p>
          </div>
        </div>

        {/* LIEN */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-bold text-slate-500 uppercase">Ton lien d&apos;invitation</p>
            <span className="text-[10px] font-bold bg-emerald-100 text-emerald-700 px-2 py-1 rounded-full">{fmt(settings.reward)} F / invité</span>
          </div>
          <div className="flex items-center gap-2 p-3 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl mb-4">
            <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center shrink-0 shadow-sm text-lg font-black text-emerald-600">{profile?.full_name?.charAt(0) || '?'}</div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-slate-500 font-bold">Code parrain</p>
              <p className="text-sm font-black text-slate-900 tracking-wider truncate">{profile?.referral_code || '—'}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={copyLink} disabled={!referralLink} className="py-3.5 bg-slate-900 text-white font-bold rounded-xl active:scale-95 transition disabled:opacity-50">{copied ? 'Copié ✓' : 'Copier le lien'}</button>
            <button onClick={shareLink} disabled={!referralLink} className="py-3.5 bg-emerald-500 text-white font-bold rounded-xl active:scale-95 transition disabled:opacity-50">Partager</button>
          </div>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5">
          <h3 className="text-sm font-black text-blue-900 mb-2">Comment gagner ?</h3>
          {['Partage ton lien avec tes amis.', "Ils s'inscrivent avec ton lien.", `Tu gagnes ${fmt(settings.reward)} FCFA automatiquement.`].map((t, i) => (
            <div key={i} className="flex gap-3 mb-2 last:mb-0">
              <div className="w-6 h-6 bg-blue-200 text-blue-700 rounded-full flex items-center justify-center text-xs font-bold shrink-0">{i + 1}</div>
              <p className="text-xs text-blue-800 leading-relaxed pt-1">{t}</p>
            </div>
          ))}
        </div>

        <button onClick={handleWithdrawClick} className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold rounded-xl shadow-lg active:scale-95 transition">
          Demander un retrait
        </button>
      </div>

      {/* RETRAIT */}
      {showWithdrawModal && conditions && (
        <div className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-sm flex items-end justify-center" onClick={() => !isRequesting && setShowWithdrawModal(false)}>
          <form onSubmit={handleWithdrawSubmit} className="bg-white rounded-t-3xl w-full max-w-md p-6 max-h-[90dvh] overflow-y-auto" style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mb-4" />
            <h2 className="text-xl font-black text-slate-900 mb-1 text-center">Retrait Bonus</h2>
            <p className="text-xs text-slate-500 text-center mb-5">Montant disponible : {fmt(available)} F</p>

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Montant à retirer (FCFA)</label>
                <input type="number" inputMode="numeric" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} max={available} min={minWithdrawal} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Pays</label>
                <select
                  value={form.country}
                  onChange={(e) => {
                    const c = PAYS.find((p) => p.code === e.target.value) || PAYS[0]
                    setForm({ ...form, country: c.code, operator: c.operateurs[0] })
                  }}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-emerald-500"
                >
                  {PAYS.map((p) => (
                    <option key={p.code} value={p.code}>{p.nom}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Réseau Mobile Money</label>
                <select value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-emerald-500">
                  {currentCountry.operateurs.map((op) => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Numéro de téléphone</label>
                <input type="tel" inputMode="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Ex: 690000000" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Nom complet (titulaire)</label>
                <input type="text" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Nom sur le compte" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-emerald-500" />
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 text-center mb-4 border border-slate-200">
              <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Tu recevras (après {settings.fee}% de frais)</p>
              <p className="text-2xl font-black text-emerald-600">{fmt(net)} F</p>
            </div>

            <button type="submit" disabled={isRequesting} className="w-full py-4 bg-emerald-500 text-white font-bold rounded-xl shadow-md disabled:opacity-50 active:scale-95 transition mb-2">
              {isRequesting ? 'Envoi…' : 'Envoyer la demande'}
            </button>
            <button type="button" onClick={() => setShowWithdrawModal(false)} disabled={isRequesting} className="w-full py-3 bg-slate-100 text-slate-700 font-bold rounded-xl text-sm">Annuler</button>
          </form>
        </div>
      )}

      {/* CONDITIONS */}
      {showConditionsModal && conditions && (
        <div className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-sm flex items-end justify-center" onClick={() => setShowConditionsModal(false)}>
          <div className="bg-white rounded-t-3xl w-full max-w-md p-6 max-h-[85dvh] overflow-y-auto" style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mb-4" />
            <h2 className="text-xl font-black text-slate-900 mb-1 text-center">Conditions non remplies</h2>
            <p className="text-xs text-slate-500 text-center mb-5">Tu dois compléter ces conditions pour retirer.</p>
            <div className="space-y-2 mb-5">
              {conditionRow(conditions.tasks_done >= conditions.required_tasks, `Accomplir ${conditions.required_tasks} tâches`, `${conditions.tasks_done} / ${conditions.required_tasks}`)}
              {conditionRow(conditions.active_refs >= conditions.required_refs, `Avoir ${conditions.required_refs} filleuls actifs`, `${conditions.active_refs} / ${conditions.required_refs}`)}
              {conditionRow(conditions.phone_set, 'Numéro de téléphone ajouté')}
              {conditionRow(conditions.email_verified, 'Email vérifié')}
            </div>
            <button onClick={() => setShowConditionsModal(false)} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-sm">Compris</button>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed left-4 right-4 z-[300] px-5 py-3 bg-slate-900 text-white text-sm font-bold rounded-2xl shadow-xl text-center" style={{ bottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
          {toast}
        </div>
      )}
    </main>
  )
}
