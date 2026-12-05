'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { SUPPORT_WHATSAPP, SUPPORT_CATEGORIES } from '@/lib/support'

const FAQ = [
  { q: 'Comment recharger mon compte ?', a: 'Depuis la page Jetons, choisis SoleasPay et le montant. Ta recharge est validée par l’équipe après vérification : tu es notifié dès qu’elle est créditée.' },
  { q: 'Comment obtenir des jetons ?', a: 'Les jetons s’achètent avec ton solde FCFA. Ils servent ensuite à débloquer des formations, louer des machines de minage, etc.' },
  { q: 'Comment convertir mes jetons ?', a: 'Depuis le tableau de bord, touche « Convertir mes jetons ». La conversion ajoute le montant à ton solde FCFA.' },
  { q: 'Quand mes preuves de tâche sont-elles validées ?', a: 'L’équipe vérifie les preuves en général sous 24 à 48 h. Tu reçois une notification à la décision.' },
  { q: 'Mon retrait n’a pas été reçu, que faire ?', a: 'Vérifie l’historique de tes transactions. Si le statut n’est pas payé, ouvre une demande « Retrait / conversion » en indiquant la date et le montant.' },
  { q: 'Comment signaler une activité suspecte ?', a: 'Change ton mot de passe dans Sécurité & confidentialité, déconnecte les autres appareils, puis ouvre une demande « Mon compte ».' },
]

export default function ServiceClientPage() {
  const [supabase] = useState(() => createClient())
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('autre')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const send = async () => {
    if (busy) return
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('support_create_ticket', { p_subject: subject, p_category: category, p_message: message })
    setBusy(false)
    if (error || !data?.success) return setMsg({ text: data?.error || error?.message || 'Envoi impossible.', ok: false })
    setMsg({ text: 'Ta demande a été envoyée. Tu la retrouves dans « Mes demandes ».', ok: true })
    setSubject(''); setMessage(''); setOpen(false)
  }

  return (
    <main className="min-h-dvh bg-slate-50 pb-24">
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-5 py-4 sticky top-0 z-50 flex items-center gap-3" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)' }}>
        <Link href="/dashboard/profil" aria-label="Retour" className="text-slate-500 bg-slate-100 p-2 rounded-full active:bg-slate-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </Link>
        <h1 className="text-lg font-black text-slate-900">Service client</h1>
      </header>

      <div className="p-4 max-w-lg mx-auto mt-2 space-y-5">
        {msg && <p className={`text-sm font-bold rounded-xl px-3 py-2 ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</p>}

        <section className="bg-gradient-to-br from-sky-500 to-blue-600 rounded-3xl p-5 text-white shadow-md space-y-3">
          <h2 className="text-base font-black">Besoin d&apos;aide ?</h2>
          <p className="text-sky-100 text-xs">Notre équipe te répond en général sous 24 h.</p>
          <button onClick={() => setOpen(true)} className="w-full bg-white text-sky-600 font-bold text-sm py-3 rounded-xl active:scale-95 transition">+ Créer une demande</button>
          <Link href="/dashboard/support" className="block w-full text-center bg-white/15 text-white font-bold text-sm py-3 rounded-xl">Voir mes demandes</Link>
          {SUPPORT_WHATSAPP && (
            <a href={`https://wa.me/${SUPPORT_WHATSAPP}`} target="_blank" rel="noopener noreferrer" className="block w-full text-center bg-[#25D366] text-white font-bold text-sm py-3 rounded-xl">Écrire sur WhatsApp</a>
          )}
        </section>

        <section>
          <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-3 px-1">Questions fréquentes</h2>
          <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
            {FAQ.map((f, i) => (
              <details key={i} className={`group p-4 ${i !== FAQ.length - 1 ? 'border-b border-slate-100' : ''}`}>
                <summary className="font-bold text-slate-900 text-sm cursor-pointer list-none flex justify-between gap-2">{f.q}<span className="text-slate-400 group-open:rotate-45 transition">+</span></summary>
                <p className="text-xs text-slate-500 leading-relaxed mt-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
          <Link href="/conditions" className="block p-4 border-b border-slate-100 font-semibold text-slate-700 text-sm">Conditions d&apos;utilisation</Link>
          <Link href="/confidentialite" className="block p-4 font-semibold text-slate-700 text-sm">Politique de confidentialité</Link>
        </section>
      </div>

      {open && (
        <div className="fixed inset-0 z-[200] bg-slate-950/60 flex items-end sm:items-center justify-center" onClick={() => !busy && setOpen(false)}>
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.25rem)' }} onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-black text-slate-900">Nouvelle demande</h2>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm">
              {SUPPORT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="Sujet (ex : recharge non créditée)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={5} placeholder="Décris le problème : date, montant, référence si tu en as une" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500" />
            <p className="text-[10px] text-slate-500">N&apos;envoie jamais ton mot de passe ni ton code de vérification.</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button onClick={() => setOpen(false)} disabled={busy} className="py-3 bg-slate-100 text-slate-700 font-bold rounded-xl">Annuler</button>
              <button onClick={send} disabled={busy || subject.trim().length < 3 || message.trim().length < 5} className="py-3 bg-sky-500 text-white font-bold rounded-xl disabled:opacity-50">{busy ? 'Envoi…' : 'Envoyer'}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
