'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { openExternal } from '@/lib/payments'

type Popup = { id: string; title: string; body: string; button_label: string; button_url: string }

/** Affiche le pop-up programmé par l'admin, selon sa fréquence (le serveur décide). */
export default function AdminPopupHost() {
  const [popup, setPopup] = useState<Popup | null>(null)

  useEffect(() => {
    const supabase = createClient()
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const { data } = await supabase.rpc('popup_due')
      if (data?.id) {
        setPopup(data as Popup)
        await supabase.rpc('popup_seen', { p_id: data.id })
      }
    })()
  }, [])

  if (!popup) return null

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-slate-900/60 p-6">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        <p className="text-lg font-black text-slate-900">{popup.title}</p>
        {popup.body && <p className="mt-2 text-sm leading-relaxed text-slate-600">{popup.body}</p>}
        <button
          type="button"
          onClick={async () => { setPopup(null); try { await openExternal(popup.button_url) } catch { /* lien invalide : ignoré */ } }}
          className="mt-5 w-full rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-3.5 font-black text-white"
        >
          {popup.button_label}
        </button>
        <button type="button" onClick={() => setPopup(null)} className="mt-3 w-full py-2 text-sm font-bold text-slate-500">
          Plus tard
        </button>
      </div>
    </div>
  )
}
