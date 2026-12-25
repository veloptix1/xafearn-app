'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ReactNode } from 'react'

const TABS = [
  { href: '/dashboard/marche', label: 'Accueil' },
  { href: '/dashboard/marche/liste', label: 'Catégories' },
  { href: '/dashboard/marche/clics', label: 'Mon lien' },
  { href: '/dashboard/market', label: 'Vendre' },
]

/** Coque du Market : en-tête, animations et sa propre barre de navigation. */
export default function MarcheShell({ title, children }: { title: string; children: ReactNode }) {
  const path = usePathname()
  return (
    <main className="min-h-screen pb-28 text-slate-900" style={{ background: 'linear-gradient(180deg,#f0f9ff 0%,#f8fafc 35%)' }}>
      <style>{`
        @keyframes mfadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes mpop { from { opacity: 0; transform: scale(.94); } to { opacity: 1; transform: none; } }
        @keyframes mshimmer { 0% { background-position: -200px 0; } 100% { background-position: 200px 0; } }
        @keyframes mfloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        .m-up { animation: mfadeUp .5s ease both; }
        .m-pop { animation: mpop .4s ease both; }
        .m-shine { background: linear-gradient(90deg,#e0f2fe 0%,#fff 50%,#e0f2fe 100%); background-size: 400px 100%; animation: mshimmer 1.6s linear infinite; }
        .m-float { animation: mfloat 3s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .m-up,.m-pop,.m-shine,.m-float { animation: none !important; } }
      `}</style>
      <header className="sticky top-0 z-20 px-4 pt-4 pb-3 bg-white/95 border-b border-sky-100">
        <p className="text-[10px] font-black uppercase tracking-widest text-sky-600">Market</p>
        <h1 className="font-black text-xl">{title}</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-5 m-up">{children}</div>
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-2 py-2 flex justify-around shadow-[0_-6px_20px_-12px_rgba(15,23,42,.25)]">
        {TABS.map((t) => {
          const active = t.href === '/dashboard/marche' ? path === t.href : path.startsWith(t.href)
          return (
            <Link key={t.href} href={t.href} className={`px-3 py-2 rounded-xl text-xs font-black transition ${active ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white scale-105' : 'text-slate-500'}`}>
              {t.label}
            </Link>
          )
        })}
      </nav>
    </main>
  )
}
