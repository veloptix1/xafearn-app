'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { homeRoute } from '@/lib/home'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mfa, setMfa] = useState<{ factorId: string } | null>(null)
  const [mfaCode, setMfaCode] = useState('')

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // 🛡️ VALIDATIONS
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) return setError('Format d\'email invalide.')
    if (password.length < 8) return setError('Mot de passe incorrect.')

    setLoading(true)
    
    const { error } = await supabase.auth.signInWithPassword({ 
      email: email.trim().toLowerCase(), 
      password 
    })
    
    if (error) {
      const m = error.message.toLowerCase()
      if (m.includes('invalid login credentials')) {
        setError('Email ou mot de passe incorrect.')
      } else if (m.includes('email not confirmed')) {
        setError('Confirme ton email avant de te connecter (vérifie aussi tes spams).')
      } else if (m.includes('rate') || m.includes('too many') || m.includes('seconds')) {
        setError('Trop de tentatives. Patiente quelques minutes avant de réessayer.')
      } else {
        setError('Connexion impossible pour le moment. Réessaie.')
      }
      setLoading(false)
      return
    }
    
    // Double authentification : si le compte en a une, on demande le code avant d'entrer
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: factors } = await supabase.auth.mfa.listFactors()
      const totp = factors?.totp?.find((f: any) => f.status === 'verified')
      if (totp) {
        setMfa({ factorId: totp.id })
        setLoading(false)
        return
      }
    }

    await finishLogin()
  }

  async function finishLogin() {
    // Alerte de connexion : enregistre l'appareil (ne bloque jamais la connexion)
    try {
      const { getDeviceKey, getDeviceLabel } = await import('@/lib/device')
      await supabase.rpc('record_login', { p_device_key: getDeviceKey(), p_label: getDeviceLabel() })
    } catch { /* silencieux */ }

    router.push(await homeRoute(supabase))
    router.refresh()
  }

  async function verifyMfa() {
    if (!mfa) return
    if (mfaCode.trim().length !== 6) return setError('Entre le code à 6 chiffres.')
    setLoading(true)
    setError(null)
    const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfa.factorId, code: mfaCode.trim() })
    if (vErr) {
      setError('Code incorrect ou expiré. Réessaie avec le code actuel.')
      setLoading(false)
      return
    }
    setMfa(null)
    setMfaCode('')
    await finishLogin()
  }

  async function cancelMfa() {
    await supabase.auth.signOut()
    setMfa(null)
    setMfaCode('')
    setError(null)
    setLoading(false)
  }

  // Étape « code de vérification »
  if (mfa) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-4 bg-slate-50">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h1 className="text-xl font-black text-slate-900">Vérification en deux étapes</h1>
          <p className="text-sm text-slate-600">Entre le code à 6 chiffres affiché dans ton application d&apos;authentification.</p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl text-center text-2xl tracking-[0.4em] font-bold outline-none focus:border-sky-500"
          />
          {error && <p className="text-sm text-rose-600 font-medium">{error}</p>}
          <button onClick={verifyMfa} disabled={loading} className="w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl disabled:opacity-50">
            {loading ? 'Vérification…' : 'Valider'}
          </button>
          <button onClick={cancelMfa} disabled={loading} className="w-full py-3 text-slate-600 font-bold text-sm">Annuler</button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-dvh flex items-center justify-center p-4 relative overflow-hidden bg-gradient-to-br from-sky-900 via-indigo-950 to-slate-950">
      <div aria-hidden className="pointer-events-none absolute inset-0"><div className="absolute -top-24 -left-20 w-96 h-96 rounded-full bg-sky-500/25 blur-3xl animate-pulse" /><div className="absolute -bottom-28 -right-20 w-96 h-96 rounded-full bg-indigo-500/30 blur-3xl animate-pulse" /></div>
      <div className="w-full max-w-md">
        <Link href="/" className="block text-center mb-6">
          <img src="/logo.png" alt="XAFEARN" className="h-10 w-auto object-contain mx-auto" />
        </Link>
        
        <div className="bg-white/95 backdrop-blur border border-white/60 p-6 rounded-3xl shadow-2xl shadow-sky-950/40">
          <h1 className="text-xl font-black text-slate-900 mb-1 text-center">Bon retour</h1>
          <p className="text-slate-500 text-xs mb-5 text-center">Connecte-toi à ton compte XAFEARN.</p>

          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">Email</label>
              <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="ton@email.com" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:border-sky-500 outline-none text-slate-900 text-sm" />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase">Mot de passe</label>
                <Link href="/forgot-password" className="text-[10px] text-sky-500 font-bold">Oublié ?</Link>
              </div>
              <input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:border-sky-500 outline-none text-slate-900 text-sm" />
            </div>

            {error && <div className="text-red-500 text-[11px] text-center bg-red-50 p-2.5 rounded-lg font-medium">{error}</div>}

            <button type="submit" disabled={loading} className="w-full py-3.5 bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-bold rounded-xl active:scale-95 disabled:opacity-50 transition shadow-lg shadow-sky-500/30 mt-2">
              {loading ? 'Connexion...' : 'Se connecter'}
            </button>
          </form>
          
          <p className="text-center text-xs text-slate-500 mt-5">
            Pas encore de compte ? <Link href="/signup" className="text-sky-500 font-bold">S'inscrire</Link>
          </p>
        </div>
      </div>
    </main>
  )
}
