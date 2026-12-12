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
export async function startMoneyFusion(kind: 'recharge' | 'activation', amount?: number, client?: { nomclient: string; numeroSend: string }): Promise<string> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Connecte-toi pour payer.')
  const body: any = kind === 'recharge' ? { kind, amount: Math.round(Number(amount)) } : { kind }
  if (client) { body.nomclient = client.nomclient; body.numeroSend = client.numeroSend }
  const res = await fetch(`${API_BASE}/api/moneyfusion/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  }).catch((e: any) => {
    throw new Error('Connexion au serveur impossible : ' + (e?.message || 'réseau'))
  })
  const text = await res.text()
  let j: any = {}
  try { j = JSON.parse(text) } catch { j = {} }
  if (!res.ok || !j.url) {
    // Message précis : code HTTP + début de la réponse (aucun secret)
    const detail = j.error || (text ? text.slice(0, 200) : 'réponse vide')
    throw new Error(`MoneyFusion (HTTP ${res.status}) : ${detail}`)
  }
  return j.url as string
}
