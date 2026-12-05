'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import Link from 'next/link'

function Content() {
  const ref = useSearchParams().get('ref') || ''
  return (
    <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-7 text-center space-y-4">
      <p className="text-5xl">⚠️</p>
      <h1 className="text-xl font-black text-slate-900">Paiement non abouti</h1>
      <p className="text-sm text-slate-600 leading-relaxed">Le paiement n&apos;a pas été finalisé. Aucun montant n&apos;a été débité de ton solde XAFEARN. Tu peux réessayer depuis la page des jetons.</p>
      {ref && <p className="text-xs text-slate-500">Référence : <span className="font-mono">{ref}</span></p>}
      <Link href="/dashboard/jetons/acheter" className="block w-full py-3.5 bg-sky-500 text-white font-bold rounded-xl">Réessayer</Link>
    </div>
  )
}

export default function PaiementEchecPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-slate-50">
      <Suspense fallback={null}><Content /></Suspense>
    </main>
  )
}
