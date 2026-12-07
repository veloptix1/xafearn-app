'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { homeRoute } from '@/lib/home'

/* ───────────── Animations (CSS, légères, désactivées si l'utilisateur les refuse) ───────────── */
const KEYFRAMES = `
@keyframes xo-spin { to { transform: rotate(360deg); } }
@keyframes xo-spin-rev { to { transform: rotate(-360deg); } }
@keyframes xo-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
@keyframes xo-drop { 0% { transform: translateY(-60px); opacity: 0; } 15% { opacity: 1; } 100% { transform: translateY(0); opacity: 1; } }
@keyframes xo-slide { 0% { transform: translateX(40px); opacity: 0; } 100% { transform: translateX(0); opacity: 1; } }
@keyframes xo-pulse { 0% { transform: scale(0.8); opacity: .7; } 100% { transform: scale(1.8); opacity: 0; } }
@keyframes xo-heart { 0% { transform: translateY(0) scale(.6); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(-70px) scale(1); opacity: 0; } }
@keyframes xo-dash { to { stroke-dashoffset: 0; } }
@keyframes xo-fade { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
@keyframes xo-glow { 0%,100% { opacity: .35; } 50% { opacity: .8; } }
@media (prefers-reduced-motion: reduce) { .xo * { animation: none !important; } }
`

/* ───────────── Illustrations SVG ───────────── */

// 1. Savoir : carte de formation + pièces qui tombent
function IllusSavoir() {
  return (
    <svg viewBox="0 0 300 260" className="w-full h-full">
      <defs>
        <linearGradient id="g1" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#0EA5E9" /><stop offset="1" stopColor="#4F46E5" /></linearGradient>
        <linearGradient id="gold" x1="0" x2="1"><stop offset="0" stopColor="#FCD34D" /><stop offset="1" stopColor="#F5B700" /></linearGradient>
      </defs>
      <circle cx="150" cy="130" r="110" fill="url(#g1)" opacity=".15" />
      <g style={{ animation: 'xo-float 4s ease-in-out infinite' }}>
        <rect x="70" y="60" width="160" height="120" rx="20" fill="#fff" />
        <rect x="70" y="60" width="160" height="70" rx="20" fill="url(#g1)" />
        <circle cx="150" cy="95" r="18" fill="#fff" opacity=".95" />
        <path d="M144 88l12 7-12 7z" fill="#4F46E5" />
        <rect x="88" y="146" width="100" height="8" rx="4" fill="#CBD5E1" />
        <rect x="88" y="162" width="64" height="8" rx="4" fill="#E2E8F0" />
      </g>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} style={{ animation: `xo-drop 1.6s ${i * 0.35}s ease-in infinite`, transformOrigin: 'center' }}>
          <circle cx={100 + i * 34} cy={20} r="13" fill="url(#gold)" stroke="#D97706" strokeWidth="2" />
          <text x={100 + i * 34} y="25" textAnchor="middle" fontSize="13" fontWeight="800" fill="#92400E">X</text>
        </g>
      ))}
    </svg>
  )
}

// 2. Market : trois annonces qui glissent + étiquette de prix
function IllusMarket() {
  const cards = [
    { y: 46, c: '#0EA5E9', t: 'Site vitrine', p: '15 000' },
    { y: 110, c: '#8B5CF6', t: 'Canal Telegram', p: '5 000' },
    { y: 174, c: '#10B981', t: 'Groupe WhatsApp', p: '3 500' },
  ]
  return (
    <svg viewBox="0 0 300 260" className="w-full h-full">
      {cards.map((k, i) => (
        <g key={i} style={{ animation: `xo-slide .7s ${i * 0.18}s ease-out both` }}>
          <rect x="50" y={k.y} width="200" height="52" rx="16" fill="#fff" />
          <rect x="62" y={k.y + 12} width="28" height="28" rx="9" fill={k.c} />
          <rect x="100" y={k.y + 14} width="88" height="8" rx="4" fill="#0F172A" opacity=".85" />
          <rect x="100" y={k.y + 28} width="56" height="6" rx="3" fill="#CBD5E1" />
          <rect x="186" y={k.y + 15} width="50" height="22" rx="11" fill={k.c} opacity=".15" />
          <text x="211" y={k.y + 30} textAnchor="middle" fontSize="11" fontWeight="800" fill={k.c}>{k.p}</text>
        </g>
      ))}
      <g style={{ animation: 'xo-float 3.2s ease-in-out infinite' }}>
        <path d="M230 8h40l-12 16 12 16h-40z" fill="#F5B700" />
        <circle cx="236" cy="24" r="3" fill="#fff" />
      </g>
    </svg>
  )
}

// 3. Réseau : avatars reliés, cœurs qui montent
function IllusReseau() {
  const nodes = [[150, 130], [70, 70], [230, 70], [60, 190], [240, 190]]
  return (
    <svg viewBox="0 0 300 260" className="w-full h-full">
      {nodes.slice(1).map(([x, y], i) => (
        <line key={i} x1="150" y1="130" x2={x} y2={y} stroke="#94A3B8" strokeWidth="2.5" strokeDasharray="200" strokeDashoffset="200" style={{ animation: `xo-dash 1.6s ${i * 0.2}s ease forwards` }} />
      ))}
      {nodes.map(([x, y], i) => (
        <g key={i}>
          {i === 0 && <circle cx={x} cy={y} r="34" fill="#0EA5E9" opacity=".25" style={{ animation: 'xo-pulse 2s ease-out infinite' }} />}
          <circle cx={x} cy={y} r={i === 0 ? 30 : 22} fill={i === 0 ? 'url(#gr)' : '#fff'} stroke={i === 0 ? 'none' : '#CBD5E1'} strokeWidth="2" />
          <text x={x} y={y + 6} textAnchor="middle" fontSize={i === 0 ? 20 : 15} fontWeight="800" fill={i === 0 ? '#fff' : '#4F46E5'}>{['A', 'K', 'M', 'R', 'S'][i]}</text>
        </g>
      ))}
      <defs><linearGradient id="gr" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#0EA5E9" /><stop offset="1" stopColor="#4F46E5" /></linearGradient></defs>
      {[0, 1, 2].map((i) => (
        <path key={i} d="M150 92c-6-5-14-2-14 5 0 6 14 14 14 14s14-8 14-14c0-7-8-10-14-5z" fill="#F43F5E" style={{ animation: `xo-heart 2.4s ${i * 0.8}s ease-out infinite`, transformOrigin: '150px 100px' }} />
      ))}
    </svg>
  )
}

// 4. Machine : engrenages qui tournent, anneau de progression, jetons qui sortent
function IllusMachine() {
  const r = 80
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 300 260" className="w-full h-full">
      <defs>
        <linearGradient id="gm" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#0EA5E9" /><stop offset="1" stopColor="#4F46E5" /></linearGradient>
        <linearGradient id="gold2" x1="0" x2="1"><stop offset="0" stopColor="#FCD34D" /><stop offset="1" stopColor="#F5B700" /></linearGradient>
      </defs>
      <circle cx="150" cy="130" r={r + 22} fill="#0EA5E9" opacity=".08" style={{ animation: 'xo-glow 3s ease-in-out infinite' }} />
      <circle cx="150" cy="130" r={r} fill="none" stroke="#1E293B" strokeWidth="14" />
      <circle cx="150" cy="130" r={r} fill="none" stroke="url(#gm)" strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * 0.25} transform="rotate(-90 150 130)" />
      <g style={{ transformOrigin: '150px 130px', animation: 'xo-spin 6s linear infinite' }}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} x="146" y="58" width="8" height="18" rx="4" fill="#fff" opacity=".9" transform={`rotate(${i * 45} 150 130)`} />
        ))}
        <circle cx="150" cy="130" r="30" fill="#fff" />
      </g>
      <g style={{ transformOrigin: '150px 130px', animation: 'xo-spin-rev 4s linear infinite' }}>
        <circle cx="150" cy="130" r="14" fill="url(#gm)" />
        <circle cx="150" cy="130" r="5" fill="#fff" />
      </g>
      {[0, 1, 2].map((i) => (
        <g key={i} style={{ animation: `xo-drop 2.2s ${i * 0.7}s ease-in infinite`, transformOrigin: 'center' }}>
          <circle cx={225 + i * 8} cy={60} r="11" fill="url(#gold2)" stroke="#D97706" strokeWidth="2" />
        </g>
      ))}
    </svg>
  )
}

/* ───────────── Écrans ───────────── */
const SCREENS = [
  {
    key: 'savoir',
    title: 'Ton savoir a de la valeur',
    text: 'Crée tes formations, vends-les, et touche une commission à chaque vente.',
    bg: 'from-sky-900 via-slate-900 to-[#0B1020]',
    Illus: IllusSavoir,
  },
  {
    key: 'market',
    title: 'Vends sur le Market',
    text: 'Sites, applications, chaînes et groupes. Publie ton annonce et mets-la en avant.',
    bg: 'from-indigo-950 via-slate-900 to-[#0B1020]',
    Illus: IllusMarket,
  },
  {
    key: 'reseau',
    title: 'Un réseau qui te rapproche',
    text: 'Publie, commente, offre des jetons aux créateurs que tu suis.',
    bg: 'from-violet-950 via-slate-900 to-[#0B1020]',
    Illus: IllusReseau,
  },
  {
    key: 'machine',
    title: 'Ton espace tourne',
    text: 'Crée ton compte en un instant et découvre tout ce que XAFEARN t\'offre.',
    bg: 'from-sky-950 via-indigo-950 to-[#0B1020]',
    Illus: IllusMachine,
  },
]

export default function OnboardingPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [checking, setChecking] = useState(true)
  const [index, setIndex] = useState(0)
  const startX = useRef<number | null>(null)
  const last = SCREENS.length - 1

  // Un membre déjà connecté va directement dans son espace
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) homeRoute(supabase).then((r) => router.replace(r))
      else setChecking(false)
    })
  }, [supabase, router])

  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)))

  if (checking) {
    return <div className="fixed inset-0 bg-[#0B1020] flex items-center justify-center"><img src="/logo.png" alt="XAFEARN" className="h-14 opacity-90 animate-pulse" /></div>
  }

  const s = SCREENS[index]
  const Illus = s.Illus

  return (
    <main
      className="xo fixed inset-0 overflow-hidden bg-[#0B1020] text-white select-none"
      onTouchStart={(e) => { startX.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (startX.current === null) return
        const dx = e.changedTouches[0].clientX - startX.current
        startX.current = null
        if (Math.abs(dx) > 50) go(dx < 0 ? index + 1 : index - 1)
      }}
    >
      <style>{KEYFRAMES}</style>

      {/* Fond qui change d'écran à écran */}
      <div className={`absolute inset-0 bg-gradient-to-b ${s.bg} transition-colors duration-700`} />
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-indigo-500/20 blur-3xl" />

      <div className="relative h-full flex flex-col" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)', paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)' }}>
        {/* En-tête */}
        <header className="flex items-center justify-between px-6 pt-2">
          <div className="flex items-center gap-2">
            <img src="/logo.png" alt="" className="h-8 w-8 rounded-xl" />
            <span className="font-black tracking-wide"><span className="text-white">XAF</span><span className="text-sky-400">EARN</span></span>
          </div>
          {index < last ? (
            <button onClick={() => go(last)} className="text-xs font-bold text-white/60 px-3 py-2 rounded-full bg-white/5">Passer</button>
          ) : <span />}
        </header>

        {/* Illustration */}
        <div className="flex-1 flex items-center justify-center px-8 min-h-0">
          <div key={s.key} className="w-full max-w-sm aspect-[300/260]" style={{ animation: 'xo-fade .5s ease' }}>
            <Illus />
          </div>
        </div>

        {/* Texte */}
        <div className="px-6 space-y-3 text-center">
          <h1 key={`t-${s.key}`} className="text-[28px] leading-tight font-black tracking-tight">{s.title}</h1>
          <p className="text-[15px] leading-relaxed text-white/70 max-w-xs mx-auto">{s.text}</p>
        </div>

        {/* Points de progression */}
        <div className="flex justify-center gap-2 mt-7">
          {SCREENS.map((_, i) => (
            <button key={i} onClick={() => go(i)} aria-label={`Écran ${i + 1}`} className={`h-2 rounded-full transition-all duration-300 ${i === index ? 'w-7 bg-sky-400' : 'w-2 bg-white/25'}`} />
          ))}
        </div>

        {/* Actions */}
        <div className="px-6 mt-6 space-y-3">
          {index < last ? (
            <button onClick={() => go(index + 1)} className="w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 font-black text-base shadow-lg shadow-sky-500/25 active:scale-[0.98] transition">Continuer</button>
          ) : (
            <>
              <Link href="/signup" className="block w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 font-black text-base text-center shadow-lg shadow-sky-500/25 active:scale-[0.98] transition">Créer mon compte</Link>
              <Link href="/login" className="block w-full py-4 rounded-2xl bg-white/10 font-bold text-center active:scale-[0.98] transition">J&apos;ai déjà un compte</Link>
            </>
          )}
        </div>

        <footer className="mt-4 flex justify-center gap-4 text-[11px] text-white/40">
          <Link href="/conditions">Conditions</Link>
          <Link href="/confidentialite">Confidentialité</Link>
          <Link href="/telecharger">Télécharger</Link>
        </footer>
      </div>
    </main>
  )
}
