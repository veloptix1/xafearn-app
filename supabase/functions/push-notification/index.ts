// XAFEARN — envoi des notifications push (Firebase Cloud Messaging v1), directement depuis Supabase.
// Déclenchée par un Database Webhook sur la table « notifications » (événement INSERT).
//
// Secrets à définir (Supabase > Edge Functions > Secrets, ou `supabase secrets set`) :
//   FIREBASE_SERVICE_ACCOUNT  = tout le contenu du JSON « compte de service » téléchargé dans Firebase
//   WEBHOOK_SECRET            = un mot de passe long ; le même dans l'en-tête du webhook (Authorization: Bearer ...)
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.
//
// Déploiement : supabase functions deploy push-notification --no-verify-jwt

const enc = new TextEncoder()

function b64url(input: ArrayBuffer | string): string {
  const bytes = typeof input === 'string' ? enc.encode(input) : new Uint8Array(input)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function getAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const pem = sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${header}.${claim}`))
  const jwt = `${header}.${claim}.${b64url(sig)}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const json = await res.json()
  if (!json.access_token) throw new Error('Jeton Google refusé : ' + JSON.stringify(json))
  return json.access_token
}

Deno.serve(async (req) => {
  try {
    const secret = Deno.env.get('WEBHOOK_SECRET')
    if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) {
      return new Response('Unauthorized', { status: 401 })
    }

    const payload = await req.json()
    const rec = payload?.record
    if (!rec?.user_id) return new Response('Rien à envoyer', { status: 200 })

    const saRaw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
    if (!saRaw) return new Response('FIREBASE_SERVICE_ACCOUNT manquant', { status: 500 })
    const sa = JSON.parse(saRaw)

    const supaUrl = Deno.env.get('SUPABASE_URL')!
    const supaKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const rest = { apikey: supaKey, Authorization: `Bearer ${supaKey}` }

    const tokRes = await fetch(`${supaUrl}/rest/v1/device_tokens?user_id=eq.${rec.user_id}&select=token`, { headers: rest })
    const tokens: { token: string }[] = await tokRes.json()
    if (!Array.isArray(tokens) || tokens.length === 0) return new Response('Aucun appareil enregistré', { status: 200 })

    const access = await getAccessToken(sa)
    const link = typeof rec.link === 'string' && rec.link.startsWith('/') ? rec.link : '/dashboard/notifications'
    let sent = 0

    for (const { token } of tokens) {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: String(rec.title ?? 'XAFEARN').slice(0, 100), body: String(rec.message ?? '').slice(0, 300) },
            data: { url: link },
            android: { priority: 'HIGH', notification: { channel_id: 'default' } },
          },
        }),
      })
      if (res.ok) {
        sent++
      } else {
        const err = await res.text()
        console.warn('FCM refus', res.status, err)
        // téléphone désinstallé / jeton périmé : on le supprime
        if (res.status === 404 || err.includes('UNREGISTERED') || err.includes('INVALID_ARGUMENT')) {
          await fetch(`${supaUrl}/rest/v1/device_tokens?token=eq.${encodeURIComponent(token)}`, { method: 'DELETE', headers: rest })
        }
      }
    }
    return new Response(JSON.stringify({ sent }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error(e)
    return new Response('Erreur : ' + (e as Error).message, { status: 500 })
  }
})
