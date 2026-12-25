'use client'

type Pt = { jour: string; monetisation: number; affiliation: number; parrainage: number }

/** Graphique en barres empilées (SVG, sans bibliothèque). Montants en FCFA. */
export default function MiniChart({ serie }: { serie: Pt[] }) {
  const max = Math.max(1, ...serie.map((p) => p.monetisation + p.affiliation + p.parrainage))
  const W = 320, H = 140, gap = 3
  const bw = Math.max(2, (W - gap * serie.length) / Math.max(serie.length, 1))
  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        {serie.map((p, i) => {
          const total = p.monetisation + p.affiliation + p.parrainage
          const h = (total / max) * (H - 8)
          const x = i * (bw + gap)
          const seg = (v: number) => (total > 0 ? (v / total) * h : 0)
          let y = H
          const parts = [
            { v: p.monetisation, c: '#0ea5e9' },
            { v: p.affiliation, c: '#4f46e5' },
            { v: p.parrainage, c: '#94a3b8' },
          ]
          return (
            <g key={p.jour}>
              {parts.map((s, k) => {
                const hh = seg(s.v)
                y -= hh
                return hh > 0 ? <rect key={k} x={x} y={y} width={bw} height={hh} rx={1} fill={s.c} /> : null
              })}
            </g>
          )
        })}
      </svg>
      <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
        <span><i className="inline-block w-2.5 h-2.5 rounded-sm bg-sky-500 mr-1" />Monétisation</span>
        <span><i className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-600 mr-1" />Affiliation</span>
        <span><i className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-400 mr-1" />Parrainage</span>
      </div>
    </div>
  )
}
