'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/** Écran de maintenance complète pour les membres. Les admins et développeurs ne sont pas bloqués. */
export default function MaintenanceGate() {
  const [state, setState] = useState<{ enabled: boolean; mode: string; message: string; reopen_at: string | null; bypass: boolean } | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.rpc('get_maintenance').then(({ data }: any) => { if (data) setState(data) })
  }, [])

  if (!state || !state.enabled || state.mode !== 'full' || state.bypass) return null

  return (
    <div className="fixed inset-0 z-[500] flex flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <img src="/logo.png" alt="XAFEARN" className="h-14 w-14 rounded-2xl shadow" />
      <p className="mt-6 text-xl font-black">Maintenance en cours</p>
      <p className="mt-3 max-w-xs text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{state.message}</p>
      {state.reopen_at && (
        <p className="mt-4 text-xs font-bold text-sky-600 dark:text-sky-400">Réouverture prévue : {new Date(state.reopen_at).toLocaleString('fr-FR')}</p>
      )}
    </div>
  )
}
