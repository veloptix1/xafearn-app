'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

/** Bouton « Cyber Lab » du tableau de bord : affiché seulement quand l'univers est activé (l'admin le voit toujours). */
export default function CyberTile() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const supabase = createClient()
    supabase.rpc('hack_list').then(({ data }: any) => {
      if (data?.success && (data.enabled || data.is_admin)) setShow(true)
    })
  }, [])
  if (!show) return null
  return (
    <Link href="/cyber" className="block rounded-2xl p-4 bg-[#070B14] border border-emerald-500/30 shadow-lg shadow-emerald-500/10 active:scale-[0.99] transition">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center font-mono font-black">{'>_'}</span>
        <div className="min-w-0">
          <p className="font-black text-white text-sm">Cyber Lab</p>
          <p className="text-[11px] text-emerald-300/70">Apprends la sécurité informatique, en toute légalité</p>
        </div>
      </div>
    </Link>
  )
}
