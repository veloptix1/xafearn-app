// XAFEARN — e-mail d'alerte de sécurité (connexion, nouvel appareil, retrait).
// Appelée par la base (trigger security_email_notify) avec le même mot de passe que push-notification.
// Secrets : WEBHOOK_SECRET, GMAIL_USER, GMAIL_APP_PASSWORD (mot de passe d'application Google).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement.
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])

Deno.serve(async (req) => {
  try {
    const secret = Deno.env.get('WEBHOOK_SECRET')
    if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) {
      return new Response('Unauthorized', { status: 401 })
    }
    const { user_id, title, message } = await req.json()
    if (typeof user_id !== 'string' || typeof title !== 'string') return new Response('Requête invalide', { status: 400 })

    const supaUrl = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const r = await fetch(`${supaUrl}/auth/v1/admin/users/${user_id}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!r.ok) return new Response('Utilisateur introuvable', { status: 404 })
    const u = await r.json()
    const to: string | undefined = u.email
    if (!to) return new Response('Pas d\'e-mail', { status: 200 })

    const gmailUser = Deno.env.get('GMAIL_USER')!
    const gmailPass = Deno.env.get('GMAIL_APP_PASSWORD')!
    const client = new SMTPClient({ connection: { hostname: 'smtp.gmail.com', port: 465, tls: true, auth: { username: gmailUser, password: gmailPass } } })
    const body = esc(String(message ?? ''))
    await client.send({
      from: `XAFEARN <${gmailUser}>`,
      to,
      subject: `XAFEARN · ${title.replace(/[\r\n]/g, ' ').slice(0, 120)}`,
      content: `${title}\n\n${message ?? ''}\n\nSi ce n'est pas toi, change ton mot de passe et active la double authentification dans Sécurité & confidentialité.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:20px;color:#0f172a">
        <h2 style="margin:0 0 12px">${esc(title)}</h2>
        <p style="line-height:1.6">${body}</p>
        <p style="line-height:1.6;color:#475569">Si ce n'est pas toi, change ton mot de passe et active la double authentification dans <b>Sécurité &amp; confidentialité</b>.</p>
        <p style="font-size:12px;color:#94a3b8">Ce message est automatique, merci de ne pas y répondre.</p></div>`,
    })
    await client.close()
    return new Response(JSON.stringify({ sent: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error(e)
    return new Response('Erreur : ' + (e as Error).message, { status: 500 })
  }
})
