'use client'

/** Plan de parrainage : schéma et gains par niveau, alignés et lisibles. */
export default function ReferralPlan({ price }: { price: number }) {
  const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')
  const levels = [
    { n: 1, pct: 50, label: 'Tes filleuls directs', bar: 'bg-sky-400' },
    { n: 2, pct: 25, label: 'Les filleuls de tes filleuls', bar: 'bg-indigo-400' },
    { n: 3, pct: 10, label: 'Le troisième niveau', bar: 'bg-amber-400' },
  ]
  return (
    <section className="rounded-3xl bg-slate-900 text-white p-5 space-y-5">
      <div className="space-y-1">
        <p className="text-[11px] font-black uppercase tracking-widest text-sky-300">Parrainage à 3 niveaux</p>
        <h2 className="text-lg font-black leading-snug">Chaque activation de ton réseau te rapporte</h2>
        <p className="text-xs text-white/60">Quand un membre active son Premium ({fmt(price)} FCFA), les parrains au-dessus de lui reçoivent une part.</p>
      </div>

      {/* Schéma */}
      <div className="rounded-2xl bg-white/5 p-3">
        <svg viewBox="0 0 320 210" className="w-full h-auto" role="img" aria-label="Schéma des 3 niveaux de parrainage">
          <g stroke="#38bdf8" strokeOpacity="0.6" strokeWidth="2" strokeDasharray="4 4" fill="none">
            <path d="M160 40 V70 M160 70 H90 M160 70 H230 M90 70 V100 M230 70 V100 M90 100 V140 M90 100 V140 M230 100 V140" />
          </g>
          <rect x="120" y="14" width="80" height="26" rx="13" fill="#f59e0b" />
          <text x="160" y="31" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a">Toi</text>

          <rect x="48" y="100" width="84" height="26" rx="13" fill="#0ea5e9" />
          <text x="90" y="117" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff">Niveau 1 · 50%</text>
          <rect x="188" y="100" width="84" height="26" rx="13" fill="#0ea5e9" />
          <text x="230" y="117" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff">Niveau 1 · 50%</text>

          <rect x="40" y="150" width="100" height="22" rx="11" fill="#6366f1" />
          <text x="90" y="165" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">Niveau 2 · 25%</text>
          <rect x="180" y="150" width="100" height="22" rx="11" fill="#6366f1" />
          <text x="230" y="165" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">Niveau 2 · 25%</text>

          <text x="160" y="200" textAnchor="middle" fontSize="9" fill="#94a3b8">Niveau 3 (10%) : les filleuls de ces niveaux 2</text>
        </svg>
      </div>

      {/* Gains : lignes alignées */}
      <div className="rounded-2xl bg-white/5 divide-y divide-white/10 overflow-hidden">
        {levels.map((l) => (
          <div key={l.n} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-black">Niveau {l.n} · {l.pct}%</p>
              <p className="text-[11px] text-white/60">{l.label}</p>
              <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div className={`h-full rounded-full ${l.bar}`} style={{ width: `${l.pct * 2}%` }} />
              </div>
            </div>
            <div className="text-right">
              <p className="text-base font-black text-amber-300">+{fmt((price * l.pct) / 100)}</p>
              <p className="text-[10px] text-white/50">FCFA par activation</p>
            </div>
          </div>
        ))}
      </div>

      {/* Exemple */}
      <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 space-y-2">
        <p className="text-xs font-black text-amber-300">Exemple</p>
        <p className="text-xs text-white/80 leading-relaxed">
          Ali, ton filleul direct, active son Premium : tu reçois <b className="text-white">+{fmt(price * 0.5)} FCFA</b>.
          Si Ali a un filleul Premium, celui-ci te rapporte <b className="text-white">+{fmt(price * 0.25)} FCFA</b> de plus, puis le niveau 3 ajoute <b className="text-white">+{fmt(price * 0.1)} FCFA</b>.
        </p>
        <p className="text-xs text-white/60">4 filleuls directs qui activent chacun leur Premium : <b className="text-white">+{fmt(price * 0.5 * 4)} FCFA</b>.</p>
      </div>

      {/* Règles */}
      <ul className="space-y-2 text-xs text-white/70">
        <li className="flex gap-2"><span className="text-emerald-400 font-black">•</span>Le versement se fait quand ton filleul active son Premium, après validation de l&apos;équipe.</li>
        <li className="flex gap-2"><span className="text-emerald-400 font-black">•</span>Un parrain reçoit une part seulement s&apos;il est lui-même Premium.</li>
        <li className="flex gap-2"><span className="text-emerald-400 font-black">•</span>Chaque versement apparaît dans ton historique de transactions.</li>
      </ul>
    </section>
  )
}
