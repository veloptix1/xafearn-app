'use client'

import { useState, useEffect, useCallback } from 'react'
import type { Ctx } from './extras'

/* eslint-disable @typescript-eslint/no-explicit-any */

const ago = (iso?: string | null) => {
  if (!iso) return '—'
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  return `il y a ${Math.floor(s / 86400)} j`
}
const CAT: Record<string, string> = { paiement: '💳 Paiement', retrait: '💸 Retrait', compte: '👤 Compte', tache: '✅ Tâche', bug: '🐞 Bug', contestation: '⚖️ Contestation', autre: '💬 Autre' }
const REASON: Record<string, string> = { spam: 'Spam', arnaque: 'Arnaque', contenu_inapproprie: 'Contenu inapproprié', faux_compte: 'Faux compte', autre: 'Autre' }
const TYPE: Record<string, string> = { post: '📝 Publication', product: '🛍️ Produit', user: '👤 Compte' }
const QUICK = [
  'Merci de ton message. Nous vérifions ton dossier et revenons vers toi très vite.',
  'Ton retrait est en cours de traitement : il sera effectué sous 72 h maximum.',
  'Nous avons levé la restriction de ton compte. Merci de respecter les règles de la plateforme.',
  'Ton problème est résolu. N’hésite pas à nous écrire si besoin.',
]
const Loading = () => <p className="text-center text-sm text-slate-500 py-10">Chargement…</p>
const Empty = ({ text }: { text: string }) => <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">{text}</div>

/* ───────────────────────────── SUPPORT ───────────────────────────── */
export function SupportTab(ctx: Ctx) {
  const { perms } = ctx
  const canTickets = perms.includes('support')
  const canReports = perms.includes('reports')
  const [sub, setSub] = useState<'tickets' | 'reports'>(canTickets ? 'tickets' : 'reports')
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {canTickets && <button onClick={() => setSub('tickets')} className={`px-4 py-2 rounded-xl text-xs font-bold ${sub === 'tickets' ? 'bg-sky-500 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>🎫 Tickets</button>}
        {canReports && <button onClick={() => setSub('reports')} className={`px-4 py-2 rounded-xl text-xs font-bold ${sub === 'reports' ? 'bg-sky-500 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>🚩 Signalements</button>}
      </div>
      {sub === 'tickets' && canTickets && <Tickets {...ctx} />}
      {sub === 'reports' && canReports && <Reports {...ctx} />}
    </div>
  )
}

function Tickets({ rpc, flash, openUser, version, bump }: Ctx) {
  const [status, setStatus] = useState('open')
  const [rows, setRows] = useState<any[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        setRows((await rpc('control_support_list', { p_status: status })) || [])
      } catch (e) {
        flash((e as Error).message, false)
        setRows([])
      }
    })()
  }, [rpc, flash, status, version])

  return (
    <>
      <div className="flex gap-2 overflow-x-auto">
        {[['open', 'À traiter'], ['answered', 'Répondus'], ['closed', 'Clos'], ['all', 'Tous']].map(([id, l]) => (
          <button key={id} onClick={() => { setRows(null); setStatus(id) }} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${status === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>
      {!rows ? <Loading /> : rows.length === 0 ? <Empty text="Aucun ticket ici 🎉" /> : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {rows.map((t) => (
            <button key={t.id} onClick={() => setOpenId(t.id)} className="w-full text-left p-3 flex gap-3">
              <span className="text-lg shrink-0">{t.priority === 'high' ? '🔥' : '🎫'}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-slate-900 truncate">{t.subject}</p>
                <p className="text-[11px] text-slate-500 truncate">{t.full_name || 'Utilisateur'} · {CAT[t.category] || t.category}{t.assigned_name ? ` · pris par ${t.assigned_name}` : ''}</p>
                <p className="text-xs text-slate-600 truncate mt-0.5">{t.last_message}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] text-slate-400">{ago(t.updated_at)}</p>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${t.status === 'open' ? 'bg-amber-100 text-amber-700' : t.status === 'answered' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>{t.status === 'open' ? 'À traiter' : t.status === 'answered' ? 'Répondu' : 'Clos'}</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {openId && <TicketThread id={openId} rpc={rpc} flash={flash} openUser={openUser} onClose={() => setOpenId(null)} onChanged={bump} />}
    </>
  )
}

function TicketThread({ id, rpc, flash, openUser, onClose, onChanged }: { id: string; rpc: Ctx['rpc']; flash: Ctx['flash']; openUser: (id: string) => void; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<any>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const d = await rpc('control_support_thread', { p_ticket_id: id })
      if (d?.error) flash(d.error, false)
      else setData(d)
    } catch (e) {
      flash((e as Error).message, false)
    }
  }, [rpc, flash, id])
  useEffect(() => {
    void load()
  }, [load])

  const send = async (close: boolean) => {
    if (text.trim().length < 2) return flash('Écris un message.', false)
    setBusy(true)
    try {
      const r = await rpc('control_support_reply', { p_ticket_id: id, p_message: text, p_close: close })
      if (r?.success === false) throw new Error(r.error)
      flash(close ? 'Réponse envoyée, ticket clos' : 'Réponse envoyée')
      setText('')
      onChanged()
      await load()
    } catch (e) {
      flash((e as Error).message, false)
    }
    setBusy(false)
  }
  const setStatus = async (status: string, assignMe = false) => {
    try {
      await rpc('control_support_set_status', { p_ticket_id: id, p_status: status, p_assign_me: assignMe })
      flash('Mis à jour')
      onChanged()
      await load()
    } catch (e) {
      flash((e as Error).message, false)
    }
  }

  const t = data?.ticket
  return (
    <div className="fixed inset-0 z-[250] bg-slate-900/60 flex items-end md:items-center justify-center" onClick={onClose}>
      <div className="bg-slate-50 rounded-t-3xl md:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-black text-slate-900 truncate">{t?.subject || '…'}</p>
            {t && <button onClick={() => openUser(t.user_id)} className="text-xs text-sky-600 font-bold">{t.full_name || 'Utilisateur'} · {t.phone || 'pas de numéro'} · ouvrir la fiche</button>}
          </div>
          <button onClick={onClose} aria-label="Fermer" className="w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-500 shrink-0">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!data ? <Loading /> : (
            <>
              {(data.restrictions || []).length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700">
                  <p className="font-black mb-1">Restrictions actives sur ce compte</p>
                  {data.restrictions.map((r: any, i: number) => <p key={i}>⛔ {r.feature}{r.reason ? ` — ${r.reason}` : ''}</p>)}
                </div>
              )}
              {data.messages.map((m: any, i: number) => (
                <div key={i} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${m.is_staff ? 'ml-auto bg-sky-500 text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-900 rounded-bl-md'}`}>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={`text-[10px] mt-1 ${m.is_staff ? 'text-sky-100' : 'text-slate-400'}`}>{m.is_staff ? m.sender_name || 'Équipe' : 'Utilisateur'} · {ago(m.created_at)}</p>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="p-3 border-t border-slate-200 bg-white rounded-b-3xl" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="flex gap-1.5 overflow-x-auto pb-2">
            {QUICK.map((q, i) => <button key={i} onClick={() => setText(q)} className="shrink-0 max-w-[14rem] truncate px-3 py-1.5 rounded-full bg-slate-100 text-[11px] text-slate-600 font-semibold">{q}</button>)}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder="Ta réponse…" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-sky-400" />
          <div className="grid grid-cols-2 gap-2 mt-2">
            <button disabled={busy} onClick={() => send(false)} className="py-3 rounded-xl bg-sky-500 text-white text-sm font-bold disabled:opacity-60">Répondre</button>
            <button disabled={busy} onClick={() => send(true)} className="py-3 rounded-xl bg-slate-900 text-white text-sm font-bold disabled:opacity-60">Répondre et clore</button>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2">
            <button onClick={() => setStatus(t?.status || 'open', true)} className="py-2 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">Me l&apos;assigner</button>
            <button onClick={() => setStatus('open')} className="py-2 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">Rouvrir</button>
            <button onClick={() => setStatus('closed')} className="py-2 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">Clore</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Reports({ rpc, flash, openUser, version, bump, perms }: Ctx) {
  const [rows, setRows] = useState<any[] | null>(null)
  const [status, setStatus] = useState('open')
  const canAct = perms.includes('users_act')

  useEffect(() => {
    ;(async () => {
      try {
        setRows((await rpc('control_reports_list', { p_status: status })) || [])
      } catch (e) {
        flash((e as Error).message, false)
        setRows([])
      }
    })()
  }, [rpc, flash, status, version])

  const act = async (r: any, action: string, label: string) => {
    if (action === 'delete' && !confirm('Supprimer définitivement ce contenu ?')) return
    const note = action === 'dismiss' ? '' : window.prompt(`${label} — message pour l'auteur (facultatif) :`, '') ?? ''
    try {
      const res = await rpc('control_report_resolve', { p_type: r.target_type, p_target_id: r.target_id, p_action: action, p_note: note })
      if (res?.success === false) throw new Error(res.error)
      flash(`${label} : fait`)
      bump()
    } catch (e) {
      flash((e as Error).message, false)
    }
  }

  return (
    <>
      <div className="flex gap-2">
        {[['open', 'À traiter'], ['done', 'Traités']].map(([id, l]) => (
          <button key={id} onClick={() => { setRows(null); setStatus(id) }} className={`px-3 py-1.5 rounded-full text-xs font-bold ${status === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>
      {!rows ? <Loading /> : rows.length === 0 ? <Empty text="Aucun signalement 🎉" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rows.map((r) => (
            <div key={r.target_type + r.target_id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black text-slate-700">{TYPE[r.target_type]}</span>
                <span className={`text-[11px] font-black px-2 py-0.5 rounded-md ${Number(r.reports) >= 3 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{r.reports} signalement(s)</span>
              </div>
              {r.preview && <p className="text-sm text-slate-800 bg-slate-50 rounded-lg p-2.5 mb-2 break-words line-clamp-4">{r.preview}</p>}
              <p className="text-[11px] text-slate-500 mb-1">Motifs : {(r.reasons || []).map((x: string) => REASON[x] || x).join(', ')}</p>
              {r.sample_detail && <p className="text-[11px] text-slate-500 italic mb-1">« {r.sample_detail} »</p>}
              {r.owner_id && <button onClick={() => openUser(r.owner_id)} className="text-xs font-bold text-sky-600 mb-2">Auteur : {r.owner_name || 'voir la fiche'}</button>}
              {status === 'open' && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button onClick={() => act(r, 'dismiss', 'Écarté')} className="py-2.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">Écarter</button>
                  <button onClick={() => act(r, 'warn', 'Avertissement')} className="py-2.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold">Avertir l&apos;auteur</button>
                  {canAct && <button onClick={() => act(r, 'restrict', 'Restriction 7 jours')} className="py-2.5 rounded-lg bg-orange-100 text-orange-800 text-xs font-bold">Restreindre l&apos;auteur</button>}
                  {canAct && r.target_type !== 'user' && <button onClick={() => act(r, 'delete', 'Contenu supprimé')} className="py-2.5 rounded-lg bg-red-100 text-red-700 text-xs font-bold">Supprimer</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/* ───────────────────────────── ÉQUIPE ───────────────────────────── */
const FALLBACK_ROLES = [['finance', '💰 Finance', 'Trésorerie, retraits, alertes financières'], ['moderation', '🛡️ Modération', 'Restrictions, suspensions, signalements'], ['support', '🎧 Support', 'Tickets et demandes des membres'], ['comms', '📣 Communication', 'Bandeaux, messages groupés, notifications'], ['growth', '📈 Croissance', 'Campagnes, statistiques et parrainage'], ['viewer', '👁️ Lecture seule', 'Consulte les tableaux de bord, sans rien modifier']]

export function TeamTab({ rpc, flash, openUser, version, bump }: Ctx) {
  const [ROLES, setROLES] = useState<string[][]>(FALLBACK_ROLES)
  const [staff, setStaff] = useState<any[] | null>(null)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<any[]>([])

  useEffect(() => {
    ;(async () => {
      try {
        setStaff((await rpc('control_staff_list')) || [])
        { const cat = await rpc('control_role_catalog'); if (Array.isArray(cat) && cat.length) setROLES(cat.filter((r: any) => r.enabled !== false).map((r: any) => [r.role, r.label, r.description])) }
      } catch (e) {
        flash((e as Error).message, false)
        setStaff([])
      }
    })()
  }, [rpc, flash, version])

  useEffect(() => {
    if (q.trim().length < 2) return setResults([])
    const t = setTimeout(async () => {
      try {
        setResults((await rpc('control_search_users', { p_query: q, p_filter: 'all', p_limit: 8, p_offset: 0 })) || [])
      } catch {
        setResults([])
      }
    }, 350)
    return () => clearTimeout(t)
  }, [q, rpc])

  const save = async (userId: string, roles: string[]) => {
    try {
      const r = await rpc('control_staff_set', { p_user_id: userId, p_roles: roles })
      if (r?.success === false) throw new Error(r.error)
      flash(roles.length ? 'Rôles enregistrés' : 'Retiré de l\'équipe')
      setQ('')
      bump()
    } catch (e) {
      flash((e as Error).message, false)
    }
  }
  const toggle = (u: any, role: string) => {
    const roles: string[] = u.roles || []
    void save(u.user_id || u.id, roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role])
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
        <p className="text-sm font-black text-slate-900 mb-1">Ajouter un membre</p>
        <p className="text-[11px] text-slate-500 mb-3">Cherche un utilisateur, puis donne-lui un rôle. Il verra uniquement les écrans de son rôle.</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, téléphone ou email…" className="w-full h-11 px-3 bg-slate-50 border border-slate-200 rounded-xl text-base outline-none focus:border-sky-400" />
        {results.map((u) => (
          <div key={u.id} className="flex items-center gap-2 py-2 border-b border-slate-100 last:border-0">
            <div className="min-w-0 flex-1"><p className="text-sm font-bold text-slate-900 truncate">{u.full_name || 'Utilisateur'}</p><p className="text-[11px] text-slate-400 truncate">{u.email || u.phone}</p></div>
            {ROLES.map(([id, label]) => <button key={id} onClick={() => save(u.id, [id])} className="px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700 text-[11px] font-bold">{label.split(' ')[0]} {id === 'finance' ? 'Fin.' : id === 'moderation' ? 'Mod.' : 'Sup.'}</button>)}
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm divide-y divide-slate-100">
        {!staff ? <Loading /> : staff.map((u) => (
          <div key={u.user_id} className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <button onClick={() => openUser(u.user_id)} className="text-sm font-black text-slate-900 truncate text-left flex-1">{u.full_name || 'Utilisateur'}</button>
              {u.super && <span className="text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded-md">ADMIN</span>}
            </div>
            <p className="text-[11px] text-slate-400 mb-2">{u.email}</p>
            {u.super ? <p className="text-[11px] text-slate-500">Tous les droits.</p> : (
              <>
                <div className="flex flex-wrap gap-2">
                  {ROLES.map(([id, label]) => {
                    const on = (u.roles || []).includes(id)
                    return <button key={id} onClick={() => toggle(u, id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${on ? 'bg-sky-500 text-white border-sky-500' : 'bg-white text-slate-600 border-slate-200'}`}>{label}</button>
                  })}
                </div>
                <button onClick={() => confirm('Retirer ce membre de l\'équipe ?') && save(u.user_id, [])} className="mt-3 text-[11px] font-bold text-red-600">Retirer de l&apos;équipe</button>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-[11px] text-slate-600 leading-relaxed">
        <p className="font-black text-slate-800 mb-1">Ce que peut faire chaque rôle</p>
        {ROLES.map(([id, label, desc]) => <p key={id}><strong>{label}</strong> : {desc}</p>)}
        <p className="mt-1">Seul l&apos;administrateur peut bloquer définitivement, régler les plafonds, publier des annonces, voir le journal et gérer l&apos;équipe.</p>
      </div>
    </div>
  )
}
