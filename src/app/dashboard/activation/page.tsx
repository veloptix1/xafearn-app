'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { moneyFusionEnabled, startMoneyFusion } from '@/lib/moneyfusion'
import PageHeader from '@/components/PageHeader'
import PaymentChannels, { type Route } from '@/components/PaymentChannels'
import ReferralPlan from '@/components/ReferralPlan'
import { useOnReturn } from '@/lib/useOnReturn'
import { startSoleasPayForReference, soleasPayEnabled } from '@/lib/soleaspay'
import {
  DEFAULT_PAYMENT_SETTINGS,
  loadPaymentSettings,
  openExternal,
  rechargeFor,
  startLeekPay,
  type PaymentMethod,
  type PaymentSettings,
} from '@/lib/payments'

type Profile = { id: string; balance: number | null; is_premium: boolean | null }

export default function ActivationPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [settings, setSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS)
  const [method, setMethod] = useState<PaymentMethod>('balance')
  const [route, setRoute] = useState<Route | null>(null)
  const [processing, setProcessing] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [mfOn, setMfOn] = useState(false)
  const [mfForm, setMfForm] = useState(false)
  const [mfName, setMfName] = useState('')
  const [mfPhone, setMfPhone] = useState('')
  const [mfBusy, setMfBusy] = useState(false)
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }: any) => {
      if (!data?.user) return
      const { data: p } = await supabase.from('profiles').select('full_name, phone').eq('id', data.user.id).single()
      if (p) { setMfName(p.full_name || ''); setMfPhone(p.phone || '') }
    })
  }, [supabase])
  useEffect(() => { moneyFusionEnabled(supabase).then(setMfOn) }, [supabase])
  const [proofId, setProofId] = useState<string | null>(null)
  const [proofText, setProofText] = useState('')

  const price = settings.activationPrice

  const refreshProfile = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) return
    const { data } = await supabase.from('profiles').select('id, balance, is_premium').eq('id', session.user.id).single()
    if (data) setProfile(data as Profile)
  }, [supabase])

  useEffect(() => {
    ;(async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      await refreshProfile()
      const base = await loadPaymentSettings(supabase)
      // SoleasPay affiché seulement si le paiement intégré est activé par l'admin
      setSettings({ ...base, soleasEnabled: await soleasPayEnabled(supabase) })
      setLoading(false)
    })()
  }, [supabase, router, refreshProfile])

  useOnReturn(refreshProfile)

  const balance = profile?.balance || 0

  const activateWithBalance = async () => {
    if (!profile) return
    if (balance < price) return alert('Solde insuffisant. Recharge-le avec LeekPay ou SoleasPay.')
    if (!confirm(`Activer le compte pour ${price.toLocaleString('fr-FR')} FCFA ?`)) return
    const { data, error } = await supabase.rpc('request_premium_activation')
    if (error || !data?.success) return alert('Demande impossible : ' + (error?.message || data?.error))
    alert(data.message || 'Demande envoyée. Ton compte sera activé après validation.')
    setInfo(data.message || 'Demande envoyée. Ton compte sera activé après validation.')
  }

  const handlePay = async () => {
    setProcessing(true)
    setInfo(null)
    try {
      if (method === 'balance') {
        await activateWithBalance()
      } else if (route) {
        const { data: lk } = await supabase.rpc('get_leekpay_link')
        const manual = method === 'leekpay' && !!lk
        const { data, error } = await supabase.rpc('request_premium_activation_payment', { p_channel: route.channel, p_country: route.country, p_network: route.network, p_manual: manual })
        if (error || !data?.success) { alert(data?.error || error?.message || 'Demande impossible'); return }
        if (method === 'leekpay') {
          if (manual) {
            setProofId(data.id)
            await openExternal(lk as string)
          } else {
            const url = await startLeekPay(data.amount, `Activation Premium ${data.reference}`)
            await openExternal(url)
          }
        } else {
          await startSoleasPayForReference(supabase, data.amount, data.reference)
        }
        setInfo(`Demande envoyée. Référence ${data.reference}. Dès que le paiement est reçu, l'équipe valide ton activation.`)
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Paiement impossible.')
    } finally {
      setProcessing(false)
    }
  }

  if (loading)
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" />
      </div>
    )

  const ctaLabel =
    method === 'balance' ? `Payer avec mon solde (${price.toLocaleString('fr-FR')} F)` : method === 'leekpay' ? 'Payer avec LeekPay' : 'Payer avec SoleasPay'

  return (
    <main className="min-h-dvh bg-slate-50 pb-6">
      <PageHeader title="Activation Premium" backHref="/dashboard" />

      <div className="p-4 max-w-md mx-auto mt-2 space-y-4">
        <div className="bg-gradient-to-br from-amber-400 to-orange-500 rounded-3xl p-6 text-white text-center shadow-lg">
          <h2 className="text-2xl font-black mb-1">Passe au niveau supérieur</h2>
          <p className="text-amber-100 text-sm">Débloque les tâches Premium et le parrainage à 3 niveaux.</p>
        </div>

        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
          <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-100">
            <span className="text-slate-500 font-medium">Frais d&apos;activation</span>
            <span className="text-2xl font-black text-slate-900">{price.toLocaleString('fr-FR')} F</span>
          </div>
          <div className="flex justify-between items-center mb-6">
            <span className="text-slate-500 font-medium">Ton solde</span>
            <span className={`font-black ${balance >= price ? 'text-emerald-600' : 'text-red-500'}`}>{balance.toLocaleString('fr-FR')} F</span>
          </div>

          {profile?.is_premium ? (
            <div className="w-full py-4 bg-emerald-50 text-emerald-600 font-bold rounded-xl text-center border border-emerald-200">✅ Ton compte est déjà activé</div>
          ) : (
            <div className="space-y-4">
              <ReferralPlan />
              <div className="h-4" />
              <PaymentChannels balance={balance} price={price} value={method} onChange={(m, r) => { setMethod(m); setRoute(r) }} />
              {mfOn && (
                <div className="space-y-3">
                  {!mfForm ? (
                    <button type="button" onClick={() => setMfForm(true)} className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-4 font-black text-white shadow-lg shadow-sky-500/30">
                      Payer et activer automatiquement (MoneyFusion)
                    </button>
                  ) : (
                    <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 space-y-3">
                      <p className="text-sm font-black text-slate-900">Tes informations pour le paiement</p>
                      <input value={mfName} onChange={(e) => setMfName(e.target.value)} placeholder="Nom complet" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm" />
                      <input value={mfPhone} onChange={(e) => setMfPhone(e.target.value)} inputMode="tel" placeholder="Numéro de téléphone (ex. 0700000000)" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm" />
                      <button type="button" disabled={mfBusy} onClick={async () => {
                        const nomclient = mfName.trim()
                        const numeroSend = mfPhone.replace(/\D/g, '')
                        if (nomclient.length < 3) return setInfo('Indique ton nom complet.')
                        if (numeroSend.length < 8) return setInfo('Indique un numéro de téléphone valide.')
                        setMfBusy(true)
                        try {
                          const url = await startMoneyFusion('activation', undefined, { nomclient, numeroSend })
                          await openExternal(url)
                          setInfo('Paiement ouvert. Ton compte est activé automatiquement dès que le paiement est confirmé.')
                          setMfForm(false)
                        } catch (e: any) {
                          setInfo(e?.message || 'Paiement impossible pour le moment.')
                        } finally { setMfBusy(false) }
                      }} className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-4 font-black text-white disabled:opacity-50">
                        {mfBusy ? 'Ouverture…' : 'Envoyer et payer'}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {info && <div className="bg-sky-50 border border-sky-200 text-sky-800 text-xs rounded-2xl p-4 leading-relaxed">{info}</div>}
              {proofId && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <p className="text-sm font-black text-slate-900">Ton reçu LeekPay</p>
                  <p className="text-[11px] text-slate-500">Après paiement, colle ici la référence de ton reçu. L&apos;équipe valide ensuite ton activation.</p>
                  <input value={proofText} onChange={(e) => setProofText(e.target.value)} placeholder="Référence du reçu" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
                  <button onClick={async () => {
                    const { data, error } = await supabase.rpc('submit_activation_proof', { p_id: proofId, p_proof: proofText })
                    if (error || !data?.success) return alert(data?.error || error?.message || 'Envoi impossible')
                    setProofId(null); setProofText(''); setInfo('Référence envoyée. Ton activation sera validée par l\'équipe.')
                  }} className="w-full py-3 bg-sky-500 text-white font-bold rounded-xl text-sm">Envoyer la référence</button>
                </div>
              )}
              <button
                onClick={handlePay}
                disabled={processing || (method === 'balance' && balance < price)}
                className="w-full py-4 bg-slate-900 text-white font-bold rounded-xl shadow-md disabled:opacity-50 active:scale-95 transition"
              >
                {processing ? 'Traitement…' : ctaLabel}
              </button>
            </div>
          )}
        </div>


      </div>
    </main>
  )
}
