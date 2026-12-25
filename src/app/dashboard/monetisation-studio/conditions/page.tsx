'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import StudioMonetShell from '@/components/StudioMonetShell'
import { createClient } from '@/lib/supabase/client'
import { loadStudio } from '@/lib/studio-data'

export default function StudioConditions() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [d, setD] = useState<any>(null)
  const [ready, setReady] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('monet_me')
    setD(data)
  }, [supabase])

  useEffect(() => {
    loadStudio().then(async (r) => { if (r.redirect) return router.replace('/login'); await load(); setReady(true) })
  }, [router, load])

  if (!ready) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-sky-200 border-t-sky-500 rounded-full animate-spin" /></div>
  if (!d?.success) return null

  const allOk = (d.conditions as any[]).every((c) => c.rules.every((r: any) => r.ok))
  const request = async () => {
    const { data, error } = await supabase.rpc('monet_request')
    setMsg(error || !data?.success ? (data?.error || error?.message) : 'Demande envoyée')
    await load()
  }

  return (
    <StudioMonetShell title="Conditions">
      {(d.conditions as any[]).map((c, i) => (
        <section key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-black text-sm">{i + 1}. {c.title}</p>
          {c.rules.map((r: any) => (
            <div key={r.id} className="flex items-start gap-2 text-sm">
              <span className={`mt-0.5 w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[11px] font-black ${r.ok ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>{r.ok ? '✓' : ''}</span>
              <span className="flex-1">{r.text}{r.auto && r.target != null && <span className="block text-[11px] text-slate-500">{Math.min(r.current ?? 0, r.target)} / {r.target}</span>}</span>
            </div>
          ))}
        </section>
      ))}
      {d.status !== 'approved' && d.status !== 'pending' && (
        <button onClick={request} disabled={!allOk && !d.is_admin} className="w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-black disabled:opacity-40">
          {allOk || d.is_admin ? 'Demander la monétisation' : 'Remplis toutes les règles pour demander'}
        </button>
      )}
      {msg && <p className="text-center text-xs font-bold text-slate-600">{msg}</p>}
    </StudioMonetShell>
  )
}
