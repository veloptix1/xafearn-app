'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** L'ancienne page « Retirer des jetons » est remplacée par la conversion. */
export default function RetirerRedirect() {
  const router = useRouter()
  useEffect(() => { router.replace('/dashboard/jetons/convertir') }, [router])
  return <div className="min-h-dvh bg-slate-50 flex items-center justify-center"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
}
