'use client'

/** Plan de parrainage détaillé : ce que gagne le parrain à chaque niveau, avec un schéma et des exemples. */
export default function ReferralPlan({ price }: { price: number }) {
  const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR')
  const levels = [
    { n: 1, pct: 50, label: 'Tes filleuls directs', color: 'from-sky-500 to-blue-600', ring: 'ring-sky-400' },
    { n: 2, pct: 25, label: 'Les filleuls de tes filleuls', color: 'from-indigo-500 to-violet-600', ring: 'ring-indigo-400' },
    { n: 3, pct: 10, label: 'Le troisième niveau', color: 'from-amber-400 to-orange-500', ring: 'ring-amber-400' },
  ]
  return (
    <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 space-y-5 overflow-hidden relative">
      <div aria-hidden className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="relative">
        <p className="text-[11px] font-black uppercase tracking-widest text-sky-300">Parrainage à 3 niveaux</p>
        <h2 className="text-xl font-black leading-tight mt-1">Chaque activation de ton réseau te rapporte</h2>
        <p className="text-xs text-white/60 mt-1">Quand un membre active son Premium, son parrain et les parrains au-dessus reçoivent une part du prix ({fmt(price)} FCFA).</p>
      </div>

      {/* Schéma */}
      <div className="relative rounded-2xl bg-white/5 p-4">
        <svg viewBox="0 0 300 220" className="w-full h-auto">
          <defs>
            <linearGradient id="lk" x1="0" x2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#6366f1" /></linearGradient>
          </defs>
          <path d="M150 34 L80 96" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M150 34 L220 96" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M80 96 L50 166" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M80 96 L110 166" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M220 96 L190 166" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M220 96 L250 166" stroke="url(#lk)" strokeWidth="2" strokeDasharray="5 5" />
          <circle cx="150" cy="34" r="22" fill="#f59e0b" />
          <text x="150" y="39" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a">Toi</text>
          <circle cx="80" cy="96" r="18" fill="#0ea5e9" /><text x="80" y="101" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">N1</text>
          <circle cx="220" cy="96" r="18" fill="#0ea5e9" /><text x="220" y="101" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">N1</text>
          <circle cx="50" cy="166" r="14" fill="#6366f1" /><text x="50" y="170" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">N2</text>
          <circle cx="110" cy="166" r="14" fill="#6366f1" /><text x="110" y="170" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">N2</text>
          <circle cx="190" cy="166" r="14" fill="#6366f1" /><text x="190" y="170" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">N2</text>
          <circle cx="250" cy="166" r="14" fill="#6366f1" /><text x="250" y="170" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">N2</text>
          <text x="150" y="210" textAnchor="middle" fontSize="10" fill="#94a3b8">N1 = filleul direct · N2 = filleul de ton filleul · etc.</text>
        </svg>
      </div>

      {/* Niveaux */}
      <div className="space-y-3">
        {levels.map((l) => (
          <div key={l.n} className={`rounded-2xl bg-white/5 p-4 ring-1 ${l.ring}/30`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`w-10 h-10 rounded-xl bg-gradient-to-br ${l.color} flex items-center justify-center font-black`}>{l.n}</span>
                <div className="min-w-0">
                  <p className="font-black text-sm">Niveau {l.n} · {l.pct}%</p>
                  <p className="text-[11px] text-white/60">{l.label}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-black text-amber-300">+{fmt((price * l.pct) / 100)}</p>
                <p className="text-[10px] text-white/50">FCFA par activation</p>
              </div>
            </div>
            <div className="mt-3 h-2 rounded-full bg-white/10 overflow-hidden">
              <div className={`h-full rounded-full bg-gradient-to-r ${l.color}`} style={{ width: `${l.pct * 2}%` }} />
            </div>
          </div>
        ))}
      </div>

      {/* Exemple */}
      <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-4 space-y-2">
        <p className="text-xs font-black text-amber-300">Exemple concret</p>
        <p className="text-xs text-white/80 leading-relaxed">Ton filleul Ali active son Premium : tu reçois <b>+{fmt(price * 0.5)} FCFA</b>. Si Ali a lui-même un filleul Premium, son parrain reçoit <b>+{fmt(price * 0.25)} FCFA</b> ; et ainsi de suite jusqu&apos;au niveau 3.</p>
        <p className="text-xs text-white/60">Si 4 filleuls directs activent chacun leur Premium : <b className="text-white">+{fmt(price * 0.5 * 4)} FCFA</b>.</p>
      </div>

      {/* Règles */}
      <ul className="space-y-2 text-xs text-white/70">
        <li className="flex gap-2"><span className="text-emerald-400 font-black">✓</span> Le versement se fait seulement quand ton filleul active son Premium, après validation de l&apos;équipe.</li>
        <li className="flex gap-2"><span className="text-emerald-400 font-black">✓</span> Un parrain reçoit une part seulement s&apos;il est lui-même Premium.</li>
        <li className="flex gap-2"><span className="text-emerald-400 font-black">✓</span> Chaque versement apparaît dans ton historique de transactions.</li>
      </ul>
    </section>
  )
}
