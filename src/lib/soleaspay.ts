import { SITE_URL } from '@/lib/config'

/**
 * Paiement SoleasPay intégré (Checkout) : crée la demande de recharge côté serveur,
 * puis ouvre la page de paiement SoleasPay. Le solde est crédité après validation par l'admin.
 * Utilisé partout où SoleasPay est proposé : jetons, activation Premium.
 */
export async function startSoleasPayRecharge(supabase: any, amount: number): Promise<string> {
  const { data: co } = await supabase.rpc('get_checkout_config')
  if (!co?.enabled || !co?.api_key) throw new Error('Le paiement par SoleasPay est indisponible pour le moment.')

  const { data: req, error } = await supabase.rpc('create_payment_request', { p_amount: Math.round(amount) })
  if (error || !req?.success) throw new Error(req?.error || error?.message || 'Demande de paiement impossible.')

  const form = document.createElement('form')
  form.method = 'POST'
  form.action = 'https://pay.soleaspay.com'
  const fields: Record<string, string> = {
    apiKey: co.api_key,
    amount: String(Math.round(amount)),
    currency: 'XAF',
    orderId: req.reference,
    description: `Recharge XAFEARN ${req.reference}`,
    shopName: 'XAFEARN',
    successUrl: `${SITE_URL}/paiement-recu?ref=${encodeURIComponent(req.reference)}`,
    failureUrl: `${SITE_URL}/paiement-echec?ref=${encodeURIComponent(req.reference)}`,
  }
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
  return req.reference as string
}

/** Vrai si le paiement SoleasPay intégré est activé par l'admin. */
export async function soleasPayEnabled(supabase: any): Promise<boolean> {
  const { data } = await supabase.rpc('get_checkout_config')
  return !!(data && data.enabled)
}

/** Paiement SoleasPay pour une demande d'activation déjà créée : la référence XAF-ACT-… sert d'identifiant de commande. */
export async function startSoleasPayForReference(supabase: any, amount: number, reference: string): Promise<void> {
  const { data: co } = await supabase.rpc('get_checkout_config')
  if (!co?.enabled || !co?.api_key) throw new Error('Le paiement par ce canal est indisponible pour le moment.')
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = 'https://pay.soleaspay.com'
  const fields: Record<string, string> = {
    apiKey: co.api_key,
    amount: String(Math.round(amount)),
    currency: 'XAF',
    orderId: reference,
    description: `Activation Premium ${reference}`,
    shopName: 'XAFEARN',
    successUrl: `${SITE_URL}/dashboard/activation`,
    failureUrl: `${SITE_URL}/dashboard/activation`,
  }
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.type = 'hidden'; input.name = name; input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}
