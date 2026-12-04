'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

const COMMON = ['password', 'motdepasse', 'azerty', 'xafearn', '12345678', '11111111', '00000000', 'qwerty']

export default function ResetPasswordPage() {
  const [supabase] = useState(() => createClient())
  const [status, setStatus] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Le lien e-mail ouvre une session temporaire de récupération : on l'attend
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) setStatus('ready')
    })
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setStatus('ready')
    })
    const t = setTimeout(() => {
      setStatus((s) => (s === 'checking' ? 'invalid' : s))
    }, 4000)
    return () => {
      clearTimeout(t)
      sub.subscription.unsubscribe()
    }
  }, [supabase])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 8) return setError('Le mot de passe doit faire au moins 8 caractères.')
    if (!/[A-Z]/.test(password)) return setError('Ajoute au moins une majuscule.')
    if (!/[a-z]/.test(password)) return setError('Ajoute au moins une minuscule.')
    if (!/[0-9]/.test(password)) return setError('Ajoute au moins un chiffre.')
    if (COMMON.some((m) => password.toLowerCase().includes(m))) return setError('Ce mot de passe est trop courant.')
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')

    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) {
      setBusy(false)
      setError('Impossible de changer le mot de passe. Le lien a peut-être expiré : demande-en un nouveau.')
      return
    }
    // Déconnecte les autres appareils : un ancien accès ne doit pas survivre au changement
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {})
    await supabase.auth.signOut().catch(() => {})
    setBusy(false)
    setStatus('done')
  }

  const card = 'bg-white border border-slate-200 p-6 md:p-8 rounded-3xl shadow-sm'
  const input = 'w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500'

  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-slate-50">
      <div className="w-full max-w-md">
        <Link href="/" className="block text-center mb-6">
          <img src="/logo.png" alt="XAFEARN" className="h-10 w-auto object-contain mx-auto" />
        </Link>

        {status === 'checking' && (
          <div className={`${card} text-center`}>
            <div className="w-8 h-8 mx-auto border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" />
            <p className="text-sm text-slate-500 mt-4">Vérification du lien…</p>
          </div>
        )}

        {status === 'invalid' && (
          <div className={`${card} text-center space-y-4`}>
            <p className="text-4xl">⚠️</p>
            <h1 className="text-xl font-black text-slate-900">Lien invalide ou expiré</h1>
            <p className="text-sm text-slate-500">Les liens de réinitialisation ne fonctionnent qu&apos;une fois et pendant un temps limité. Demande-en un nouveau.</p>
            <Link href="/forgot-password" className="block w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl">Demander un nouveau lien</Link>
          </div>
        )}

        {status === 'ready' && (
          <form onSubmit={submit} className={`${card} space-y-4`}>
            <h1 className="text-xl font-black text-slate-900 text-center">Nouveau mot de passe</h1>
            <p className="text-xs text-slate-500 text-center">Choisis un mot de passe que tu n&apos;utilises nulle part ailleurs.</p>
            <input type="password" autoComplete="new-password" placeholder="Nouveau mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
            <input type="password" autoComplete="new-password" placeholder="Confirmer le mot de passe" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
            <div className="bg-sky-50 border border-sky-100 p-3 rounded-lg">
              <ul className="text-[11px] text-sky-800 space-y-0.5 list-disc pl-4">
                <li>8 caractères minimum</li>
                <li>Une majuscule, une minuscule et un chiffre</li>
              </ul>
            </div>
            {error && <div className="text-red-500 text-sm text-center bg-red-50 p-2.5 rounded-lg">{error}</div>}
            <button type="submit" disabled={busy} className="w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl disabled:opacity-50">
              {busy ? 'Enregistrement…' : 'Changer le mot de passe'}
            </button>
          </form>
        )}

        {status === 'done' && (
          <div className={`${card} text-center space-y-4`}>
            <p className="text-4xl">✅</p>
            <h1 className="text-xl font-black text-slate-900">Mot de passe modifié</h1>
            <p className="text-sm text-slate-500">Tu peux maintenant te connecter avec ton nouveau mot de passe. Les autres appareils ont été déconnectés.</p>
            <Link href="/login" className="block w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl">Se connecter</Link>
          </div>
        )}
      </div>
    </main>
  )
}
