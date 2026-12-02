'use client'

import { useId } from 'react'

export type MachineArtKind = 'rig' | 'asic' | 'rack' | 'container' | 'solar' | 'cluster' | 'titan'

export const MACHINE_ARTS: { key: MachineArtKind; label: string }[] = [
  { key: 'rig', label: 'Rig ouvert' },
  { key: 'asic', label: 'Boîtier ASIC' },
  { key: 'rack', label: 'Rack serveur' },
  { key: 'container', label: 'Container' },
  { key: 'solar', label: 'Ferme solaire' },
  { key: 'cluster', label: 'Cluster refroidi' },
  { key: 'titan', label: 'Titan' },
]

// Ventilateur : tourne quand la machine est en location
function Fan({ cx, cy, r, active, speed = '0.7s' }: { cx: number; cy: number; r: number; active: boolean; speed?: string }) {
  const blades = [0, 60, 120, 180, 240, 300]
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
      <g
        style={active ? { transformBox: 'fill-box', transformOrigin: 'center', animation: `spin ${speed} linear infinite` } : undefined}
      >
        {blades.map((a) => (
          <ellipse key={a} cx={cx} cy={cy - r * 0.5} rx={r * 0.2} ry={r * 0.42} fill="#38bdf8" opacity="0.9" transform={`rotate(${a} ${cx} ${cy})`} />
        ))}
      </g>
      <circle cx={cx} cy={cy} r={r * 0.2} fill="#e2e8f0" />
    </g>
  )
}

function Led({ cx, cy, color, active, delay = 0 }: { cx: number; cy: number; color: string; active: boolean; delay?: number }) {
  return (
    <circle
      cx={cx}
      cy={cy}
      r="1.8"
      fill={active ? color : '#475569'}
      style={active ? { animation: `ledblink 1.2s ease-in-out ${delay}s infinite` } : undefined}
    />
  )
}

// Plaque avec le logo XAFEARN
function LogoPlate({ x, y, w = 60 }: { x: number; y: number; w?: number }) {
  const h = w / 4 + 5
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.8" />
      <image href="/logo.png" x={x + 2} y={y + 2.5} width={w - 4} height={(w - 4) / 4} preserveAspectRatio="xMidYMid meet" />
    </g>
  )
}

export default function MachineArt({ art, active = false, className = '' }: { art: string; active?: boolean; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const g = (n: string) => `${n}-${uid}`

  const defs = (
    <defs>
      <linearGradient id={g('metal')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#94a3b8" />
        <stop offset="1" stopColor="#475569" />
      </linearGradient>
      <linearGradient id={g('dark')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#334155" />
        <stop offset="1" stopColor="#0f172a" />
      </linearGradient>
      <linearGradient id={g('blue')} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#0ea5e9" />
        <stop offset="1" stopColor="#0b2a5b" />
      </linearGradient>
      <linearGradient id={g('gold')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fde68a" />
        <stop offset="1" stopColor="#d97706" />
      </linearGradient>
      <linearGradient id={g('glass')} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#38bdf8" stopOpacity="0.85" />
        <stop offset="1" stopColor="#1d4ed8" stopOpacity="0.9" />
      </linearGradient>
      <radialGradient id={g('glow')} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#38bdf8" stopOpacity="0.55" />
        <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
      </radialGradient>
    </defs>
  )

  let body: React.ReactNode = null

  if (art === 'rig') {
    // Rig ouvert : cadre métallique + 3 cartes graphiques
    body = (
      <g>
        <rect x="24" y="108" width="152" height="8" rx="2" fill={`url(#${g('metal')})`} />
        <rect x="28" y="24" width="5" height="88" fill={`url(#${g('metal')})`} />
        <rect x="167" y="24" width="5" height="88" fill={`url(#${g('metal')})`} />
        <rect x="24" y="22" width="152" height="6" rx="2" fill={`url(#${g('metal')})`} />
        <LogoPlate x={70} y={6} w={60} />
        {[34, 58, 82].map((y, i) => (
          <g key={y}>
            <rect x="36" y={y} width="128" height="19" rx="3" fill={`url(#${g('dark')})`} stroke="#64748b" strokeWidth="0.8" />
            <rect x="40" y={y + 3} width="30" height="13" rx="1.5" fill="#0b2a5b" />
            <Fan cx={96} cy={y + 9.5} r={7.5} active={active} speed={`${0.6 + i * 0.1}s`} />
            <Fan cx={128} cy={y + 9.5} r={7.5} active={active} speed={`${0.65 + i * 0.1}s`} />
            <Led cx={154} cy={y + 6} color="#22c55e" active={active} delay={i * 0.2} />
            <Led cx={154} cy={y + 13} color="#f59e0b" active={active} delay={i * 0.2 + 0.4} />
          </g>
        ))}
        <path d="M24 116 q-8 10 -16 10 M176 116 q8 10 16 10" stroke="#fbbf24" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    )
  } else if (art === 'asic') {
    body = (
      <g>
        <rect x="26" y="30" width="148" height="86" rx="8" fill={`url(#${g('blue')})`} stroke="#0b2a5b" strokeWidth="1.5" />
        <rect x="32" y="36" width="136" height="74" rx="5" fill={`url(#${g('dark')})`} />
        <Fan cx={72} cy={73} r={28} active={active} speed="0.9s" />
        <Fan cx={128} cy={73} r={28} active={active} speed="0.9s" />
        {[0, 1, 2, 3, 4].map((i) => (
          <line key={i} x1={42} x2={158} y1={44 + i * 3} y2={44 + i * 3} stroke="#1e293b" strokeWidth="0.8" opacity="0.0" />
        ))}
        <LogoPlate x={70} y={10} w={60} />
        <rect x="76" y="112" width="48" height="10" rx="2" fill={`url(#${g('metal')})`} />
        <Led cx={40} cy={42} color="#22c55e" active={active} />
        <Led cx={47} cy={42} color="#38bdf8" active={active} delay={0.3} />
        <Led cx={54} cy={42} color="#f59e0b" active={active} delay={0.6} />
        <path d="M174 90 q14 0 14 14 v18" stroke="#fbbf24" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </g>
    )
  } else if (art === 'rack') {
    body = (
      <g>
        <rect x="52" y="8" width="96" height="124" rx="4" fill={`url(#${g('dark')})`} stroke="#64748b" strokeWidth="1.5" />
        <LogoPlate x={70} y={12} w={60} />
        {[0, 1, 2, 3, 4].map((i) => {
          const y = 34 + i * 19
          return (
            <g key={i}>
              <rect x="58" y={y} width="84" height="15" rx="2" fill={`url(#${g('metal')})`} />
              {[0, 1, 2, 3].map((k) => (
                <rect key={k} x={63 + k * 13} y={y + 3} width="10" height="9" rx="1" fill="#1e293b" />
              ))}
              <Led cx={122} cy={y + 5} color="#22c55e" active={active} delay={i * 0.15} />
              <Led cx={122} cy={y + 10} color="#38bdf8" active={active} delay={i * 0.15 + 0.3} />
              <rect x="130" y={y + 4} width="8" height="7" rx="1" fill="#0b2a5b" />
            </g>
          )
        })}
        <rect x="48" y="130" width="104" height="6" rx="2" fill={`url(#${g('metal')})`} />
      </g>
    )
  } else if (art === 'container') {
    body = (
      <g>
        <rect x="12" y="32" width="176" height="84" rx="3" fill="#0b2a5b" stroke="#0a1f44" strokeWidth="1.5" />
        {Array.from({ length: 17 }).map((_, i) => (
          <rect key={i} x={18 + i * 10} y="36" width="4" height="76" fill="#12408a" />
        ))}
        <rect x="12" y="116" width="176" height="6" fill="#475569" />
        <rect x="12" y="28" width="176" height="5" fill="#334155" />
        <LogoPlate x={70} y={50} w={60} />
        <rect x="150" y="72" width="30" height="38" rx="2" fill="#0a1f44" stroke="#38bdf8" strokeWidth="1" />
        <line x1="165" y1="72" x2="165" y2="110" stroke="#38bdf8" strokeWidth="1" />
        <Fan cx={40} cy={90} r={12} active={active} speed="1s" />
        <Fan cx={80} cy={90} r={12} active={active} speed="1s" />
        <Led cx={110} cy={86} color="#22c55e" active={active} />
        <Led cx={118} cy={86} color="#f59e0b" active={active} delay={0.5} />
        <rect x="150" y="18" width="30" height="10" rx="2" fill={`url(#${g('metal')})`} />
        <Fan cx={165} cy={23} r={4.5} active={active} speed="0.5s" />
      </g>
    )
  } else if (art === 'solar') {
    body = (
      <g>
        <circle cx="168" cy="26" r="13" fill={`url(#${g('gold')})`} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="168" y1="8" x2="168" y2="4" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" transform={`rotate(${a} 168 26)`} />
        ))}
        <g transform="skewX(-12) translate(18 0)">
          {[0, 1, 2].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect key={`${r}${c}`} x={20 + c * 36} y={30 + r * 22} width="33" height="19" rx="1.5" fill={`url(#${g('glass')})`} stroke="#e2e8f0" strokeWidth="1" />
            ))
          )}
        </g>
        <rect x="30" y="98" width="140" height="6" fill={`url(#${g('metal')})`} />
        <rect x="68" y="102" width="64" height="30" rx="3" fill={`url(#${g('dark')})`} stroke="#64748b" strokeWidth="1" />
        <LogoPlate x={72} y={105} w={56} />
        <Led cx={78} cy={127} color="#22c55e" active={active} />
        <Led cx={86} cy={127} color="#38bdf8" active={active} delay={0.4} />
        <Fan cx={116} cy={125} r={5} active={active} speed="0.6s" />
      </g>
    )
  } else if (art === 'cluster') {
    body = (
      <g>
        <rect x="14" y="116" width="172" height="10" rx="3" fill={`url(#${g('metal')})`} />
        {[34, 82, 130].map((x, i) => (
          <g key={x}>
            <rect x={x} y="30" width="38" height="86" rx="7" fill={`url(#${g('glass')})`} stroke="#e2e8f0" strokeWidth="1.5" />
            <rect x={x + 6} y="44" width="26" height="60" rx="3" fill="#0f172a" opacity="0.85" />
            {[0, 1, 2, 3].map((k) => (
              <rect key={k} x={x + 9} y={48 + k * 14} width="20" height="9" rx="1" fill="#1e3a8a" stroke="#38bdf8" strokeWidth="0.6" />
            ))}
            {[0, 1, 2].map((k) => (
              <circle
                key={k}
                cx={x + 10 + k * 9}
                cy={100}
                r="2.2"
                fill="#bae6fd"
                opacity="0.8"
                style={active ? { animation: `bubble 2.2s ease-in ${k * 0.5 + i * 0.3}s infinite` } : undefined}
              />
            ))}
            <rect x={x + 4} y="24" width="30" height="8" rx="2" fill={`url(#${g('metal')})`} />
            <Led cx={x + 19} cy={112} color="#22c55e" active={active} delay={i * 0.3} />
          </g>
        ))}
        <path d="M53 26 V14 H101 V26 M101 14 H149 V26" stroke="#38bdf8" strokeWidth="3" fill="none" strokeLinecap="round" />
        <LogoPlate x={70} y={2} w={60} />
      </g>
    )
  } else {
    // titan : grande tour dorée avec cœur lumineux
    body = (
      <g>
        <circle cx="100" cy="70" r="60" fill={`url(#${g('glow')})`} style={active ? { animation: 'ledblink 2s ease-in-out infinite' } : undefined} />
        <rect x="18" y="52" width="40" height="76" rx="5" fill={`url(#${g('dark')})`} stroke={`url(#${g('gold')})`} strokeWidth="2" />
        <rect x="142" y="52" width="40" height="76" rx="5" fill={`url(#${g('dark')})`} stroke={`url(#${g('gold')})`} strokeWidth="2" />
        <Fan cx={38} cy={78} r={12} active={active} speed="0.5s" />
        <Fan cx={162} cy={78} r={12} active={active} speed="0.5s" />
        <Fan cx={38} cy={108} r={9} active={active} speed="0.6s" />
        <Fan cx={162} cy={108} r={9} active={active} speed="0.6s" />
        <rect x="62" y="28" width="76" height="100" rx="7" fill={`url(#${g('dark')})`} stroke={`url(#${g('gold')})`} strokeWidth="2.5" />
        <path d="M62 28 L100 8 L138 28 Z" fill={`url(#${g('gold')})`} />
        <circle cx="100" cy="68" r="17" fill="#0b2a5b" stroke={`url(#${g('gold')})`} strokeWidth="2.5" />
        <circle cx="100" cy="68" r="9" fill="#38bdf8" style={active ? { animation: 'ledblink 1s ease-in-out infinite' } : undefined} />
        <LogoPlate x={70} y={92} w={60} />
        <Led cx={72} cy={38} color="#f59e0b" active={active} />
        <Led cx={128} cy={38} color="#22c55e" active={active} delay={0.4} />
        <rect x="12" y="128" width="176" height="8" rx="3" fill={`url(#${g('gold')})`} />
      </g>
    )
  }

  return (
    <svg viewBox="0 0 200 140" className={className} role="img" aria-label="Machine de minage XAFEARN" xmlns="http://www.w3.org/2000/svg">
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes ledblink { 0%,100% { opacity: 1; } 50% { opacity: .25; } }
        @keyframes bubble { 0% { transform: translateY(0); opacity: .9; } 100% { transform: translateY(-50px); opacity: 0; } }
      `}</style>
      {defs}
      {body}
    </svg>
  )
}
