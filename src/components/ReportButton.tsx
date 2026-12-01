'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const REASONS: [string, string][] = [
  ['spam', 'Spam ou publicité abusive'],
  ['arnaque', 'Arnaque ou promesse mensongère'],
  ['contenu_inapproprie', 'Contenu inapproprié'],
  ['faux_compte', 'Faux compte'],
  ['autre', 'Autre'],
]

/** Petit drapeau « Signaler » : envoie un signalement à la modération (une fois par contenu et par personne). */
export default function ReportButton({ type, targetId, className = '' }: { type: 'post' | 'product' | 'user'; targetId: string; className?: string }) {
  const [supabase] = useState(() => createClient())
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('spam')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async () => {
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('report_content', { p_type: type, p_target_id: String(targetId), p_reason: reason, p_details: details || null })
    setBusy(false)
    if (err || data?.success === false) return setError(data?.error || 'Envoi impossible. Réessaie.')
    setDone(true)
    setTimeout(() => {
      setOpen(false)
      setDone(false)
      setDetails('')
    }, 1600)
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Signaler" className={`text-slate-400 active:text-red-500 ${className}`}>
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 21V5m0 0c4-3 6 3 10 0s5 0 8-1v9c-3 1-4-1-8 1s-6-3-10 0" /></svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-[350] bg-slate-900/60 flex items-end justify-center" onClick={() => !busy && setOpen(false)}>
          <div className="bg-white rounded-t-3xl w-full max-w-md p-5" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
            {done ? (
              <p className="text-center font-black text-emerald-600 py-8">Merci, signalement envoyé ✔</p>
            ) : (
              <>
                <h2 className="text-lg font-black text-slate-900 mb-3">Signaler ce contenu</h2>
                <div className="space-y-2 mb-3">
                  {REASONS.map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setReason(id)} className={`w-full text-left px-4 py-3 rounded-xl border-2 text-sm font-semibold ${reason === id ? 'border-red-500 bg-red-50 text-red-700' : 'border-slate-200 text-slate-700'}`}>{label}</button>
                  ))}
                </div>
                <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={2} maxLength={500} placeholder="Précisions (facultatif)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-sky-400" />
                {error && <p className="text-xs text-red-600 font-semibold mt-2">{error}</p>}
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button onClick={() => setOpen(false)} disabled={busy} className="py-3.5 rounded-xl bg-slate-100 text-slate-700 font-bold">Annuler</button>
                  <button onClick={send} disabled={busy} className="py-3.5 rounded-xl bg-red-600 text-white font-bold disabled:opacity-60">{busy ? '…' : 'Signaler'}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
