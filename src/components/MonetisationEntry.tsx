'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

/** Bouton « Monétisation » du profil : visible seulement à partir du seuil défini par l'admin (10 invités par défaut). */
export default function MonetisationEntry() {
  const [supabase] = useState(() => createClient())
  const [show, setShow] = useState(false)
  useEffect(() => {
    supabase.rpc('monet_me').then(({ data }: any) => { if (data?.success && data.button_visible) setShow(true) })
  }, [supabase])
  if (!show) return null
  return (
    <Link href="/dashboard/monetisation-studio" className="mb-5 flex items-center justify-between rounded-3xl border border-sky-200 bg-gradient-to-r from-sky-50 to-indigo-50 p-4 active:scale-[0.99] transition">
      <span>
        <span className="block font-black text-slate-900">Monétisation</span>
        <span className="block text-xs text-slate-600">Découvre comment monétiser ton contenu</span>
      </span>
      <span className="text-sky-600 font-black">›</span>
    </Link>
  )
}
