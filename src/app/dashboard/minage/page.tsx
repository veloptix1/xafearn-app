'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import MiningCard from '@/components/MiningCard'
import MiningMachines from '@/components/MiningMachines'
import BottomNav from '@/components/BottomNav'

export default function MinagePage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) router.replace('/login')
      else setReady(true)
    })
  }, [router])

  if (!ready) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-28">
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-4 flex items-center gap-3 sticky top-0 z-40">
        <Link href="/dashboard" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="font-bold text-slate-900 flex-1">Minage</h1>
      </header>

      <div className="p-4 w-full max-w-md mx-auto space-y-6">
        <MiningCard />
        <MiningMachines />
      </div>

      <BottomNav />
    </main>
  )
}
