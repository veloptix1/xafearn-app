'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Lvl = { num: number; track: string; title: string; status: string; done: boolean; accessible: boolean }
type Detail = { num: number; track: string; title: string; lesson: string; has_lab: boolean; status: string }

const RULES = ['Tu n\'attaques jamais un système sans autorisation écrite.', 'Ce lab est une simulation : aucun risque pour personne.', 'Tu apprends pour défendre, auditer et protéger.', 'Une faille trouvée dans un vrai service se signale au responsable.']

export default function CyberPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [levels, setLevels] = useState<Lvl[]>([])
  const [current, setCurrent] = useState<Detail | null>(null)
  const [term, setTerm] = useState<{ cmd: string; out: string }[]>([])
  const [cmd, setCmd] = useState('')
  const [flag, setFlag] = useState('')
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('hack_list')
    if (error || !data?.success) { setLevels([]); return }
    setEnabled(!!data.enabled || !!data.is_admin)
    setIsAdmin(!!data.is_admin)
    setLevels(data.levels || [])
  }, [supabase])

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      await load()
      setLoading(false)
    })()
  }, [supabase, router, load])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [term])

  const open = async (num: number) => {
    const { data } = await supabase.rpc('hack_get', { p_num: num })
    if (!data?.success) return setMsg({ t: data?.error || 'Niveau indisponible', ok: false })
    setCurrent(data as Detail)
    setTerm([{ cmd: '', out: `Connecté au laboratoire simulé. Tape help.` }])
    setFlag(''); setMsg(null)
  }

  const run = async () => {
    const c = cmd.trim()
    if (!current || !c) return
    setCmd('')
    const { data } = await supabase.rpc('hack_exec', { p_num: current.num, p_cmd: c })
    setTerm((t) => [...t, { cmd: c, out: data?.success ? data.output : (data?.error || 'Erreur') }])
  }

  const submit = async () => {
    if (!current || !flag.trim()) return
    const { data, error } = await supabase.rpc('hack_submit', { p_num: current.num, p_flag: flag })
    if (error || !data?.success) return setMsg({ t: data?.error || error?.message || 'Échec', ok: false })
    setMsg({ t: 'Niveau réussi. Le suivant est débloqué.', ok: true })
    await load()
  }

  if (loading) return <div className="fixed inset-0 bg-[#05080F] flex items-center justify-center"><div className="w-8 h-8 border-4 border-emerald-900 border-t-emerald-400 rounded-full animate-spin" /></div>

  if (!enabled) {
    return (
      <main className="fixed inset-0 bg-[#05080F] text-white flex flex-col items-center justify-center p-8 text-center gap-4">
        <p className="font-mono text-emerald-400 text-lg">Cyber Lab indisponible</p>
        <p className="text-sm text-white/50">L'univers est temporairement fermé. Reviens bientôt.</p>
        <Link href="/dashboard" className="px-5 py-3 rounded-xl bg-emerald-500/15 text-emerald-300 font-bold">Retour</Link>
      </main>
    )
  }

  const tracks = Array.from(new Set(levels.map((l) => l.track)))
  const doneCount = levels.filter((l) => l.done).length

  return (
    <main className="fixed inset-0 bg-[#05080F] text-white overflow-hidden flex flex-col">
      <header className="flex items-center justify-between px-4 pb-3 border-b border-emerald-500/20" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0.75rem)' }}>
        <button onClick={() => (current ? setCurrent(null) : router.push('/dashboard'))} className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-emerald-400 font-mono">←</button>
        <div className="font-mono text-sm"><span className="text-emerald-400">cyber</span><span className="text-white/50">@xafearn</span><span className="text-emerald-400"> ~</span></div>
        <span className="font-mono text-[11px] text-emerald-300/80">{doneCount}/{levels.length || 0}</span>
      </header>

      {!current && (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          {isAdmin && <p className="text-[11px] font-mono text-amber-300 bg-amber-400/10 rounded-lg px-3 py-2">Mode admin : tous les niveaux sont ouverts.</p>}
          <section className="rounded-2xl border border-emerald-500/20 p-4 bg-white/[0.02]">
            <p className="font-mono text-emerald-400 text-sm mb-2">{'> règles d\'éthique'}</p>
            <ul className="space-y-1.5 text-xs text-white/70 font-mono">
              {RULES.map((r) => <li key={r}>• {r}</li>)}
            </ul>
          </section>
          {tracks.map((tr) => (
            <section key={tr}>
              <p className="font-mono text-emerald-400 text-xs uppercase tracking-widest mb-2">{tr}</p>
              <div className="grid grid-cols-1 gap-2">
                {levels.filter((l) => l.track === tr).map((l) => (
                  <button key={l.num} disabled={!l.accessible} onClick={() => open(l.num)} className={`flex items-center gap-3 text-left rounded-xl p-3 border transition ${l.accessible ? 'border-emerald-500/30 bg-emerald-500/5 active:scale-[0.99]' : 'border-white/5 bg-white/[0.02] opacity-50'}`}>
                    <span className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono text-xs font-black ${l.done ? 'bg-emerald-500 text-[#05080F]' : 'bg-white/5 text-white/60'}`}>{l.done ? 'OK' : String(l.num).padStart(3, '0')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold truncate">{l.title}</span>
                      <span className="block text-[10px] font-mono text-white/40">{l.status === 'draft' ? 'brouillon (admin)' : l.accessible ? (l.done ? 'réussi' : 'disponible') : 'verrouillé'}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          {levels.length === 0 && <p className="text-center text-sm text-white/50 py-10 font-mono">Aucun niveau disponible pour le moment.</p>}
        </div>
      )}

      {current && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-white/5">
            <p className="font-mono text-[11px] text-emerald-400">{current.track} · niveau {String(current.num).padStart(3, '0')}</p>
            <h2 className="font-black text-lg">{current.title}</h2>
          </div>
          <div className="px-4 py-3 max-h-[30dvh] overflow-y-auto">
            <pre className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/80 font-sans">{current.lesson || 'Contenu bientôt disponible.'}</pre>
          </div>
          {current.has_lab ? (
            <>
              <div className="flex-1 min-h-[120px] overflow-y-auto px-4 py-3 bg-black/40 font-mono text-[12px] space-y-2">
                {term.map((t, i) => (
                  <div key={i}>
                    {t.cmd && <p className="text-emerald-400">etudiant@lab:~$ {t.cmd}</p>}
                    {t.out && <p className="text-white/80 whitespace-pre-wrap">{t.out}</p>}
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <div className="px-4 py-2 flex gap-2 border-t border-white/5">
                <input value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="commande (help)" className="flex-1 bg-white/5 rounded-lg px-3 py-2 font-mono text-sm outline-none focus:ring-1 focus:ring-emerald-500" />
                <button onClick={run} className="px-4 rounded-lg bg-emerald-500/20 text-emerald-300 font-mono text-sm">Exécuter</button>
              </div>
              <div className="px-4 pb-4 pt-2 space-y-2">
                <div className="flex gap-2">
                  <input value={flag} onChange={(e) => setFlag(e.target.value)} placeholder="XAF{...}" className="flex-1 bg-white/5 rounded-lg px-3 py-2 font-mono text-sm outline-none focus:ring-1 focus:ring-emerald-500" />
                  <button onClick={submit} className="px-4 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-500 text-[#05080F] font-black text-sm">Valider</button>
                </div>
                {msg && <p className={`text-xs font-mono ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{msg.t}</p>}
              </div>
            </>
          ) : (
            <div className="flex-1 p-4 text-sm text-white/50 font-mono">Ce niveau n&apos;a pas encore de simulation.</div>
          )}
        </div>
      )}
    </main>
  )
}
