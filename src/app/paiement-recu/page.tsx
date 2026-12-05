'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import Link from 'next/link'

function Content() {
  const ref = useSearchParams().get('ref') || ''
  return (
    <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-7 text-center space-y-4">
      <p className="text-5xl">✅</p>
      <h1 className="text-xl font-black text-slate-900">Paiement reçu</h1>
      <p className="text-sm text-slate-600 leading-relaxed">Merci ! Ton paiement est en cours de validation par l&apos;équipe XAFEARN. Ton solde sera crédité dès la validation, et tu recevras une notification.</p>
      {ref && <p className="text-xs text-slate-500">Référence : <span className="font-mono font-bold">{ref}</span></p>}
      <Link href="/dashboard" className="block w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl">Retour à mon espace</Link>
    </div>
  )
}

export default function PaiementRecuPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-slate-50">
      <Suspense fallback={null}><Content /></Suspense>
    </main>
  )
}
