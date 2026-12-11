// Adresse canonique (www) : pas de redirection, requêtes POST fiables
const API_BASE = 'https://www.getagriculture.store'
import { createClient } from '@/lib/supabase/client'

/** MoneyFusion est-il activé par l'admin ? (activé par défaut) */
export async function moneyFusionEnabled(supabase?: ReturnType<typeof createClient>): Promise<boolean> {
  try {
    const sb = supabase ?? createClient()
    const { data } = await sb.rpc('get_payment_providers')
    return data ? !!data.moneyfusion : true
  } catch {
    return false
  }
}

/** Crée un paiement MoneyFusion côté site (le montant est calculé et vérifié sur le serveur). Renvoie l'URL de paiement. */
export async function startMoneyFusion(kind: 'recharge' | 'activation', amount?: number): Promise<string> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Connecte-toi pour payer.')
  const body = kind === 'recharge' ? { kind, amount: Math.round(Number(amount)) } : { kind }
  const res = await fetch(`${API_BASE}/api/moneyfusion/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || !j.url) throw new Error(j.error || 'Paiement MoneyFusion impossible pour le moment.')
  return j.url as string
}
