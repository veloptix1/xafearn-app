'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ReactNode } from 'react'

const TABS = [
  { href: '/dashboard/monetisation-studio', label: 'Accueil' },
  { href: '/dashboard/monetisation-studio/revenus', label: 'Revenus' },
  { href: '/dashboard/monetisation-studio/ventes', label: 'Ventes' },
  { href: '/dashboard/monetisation-studio/conditions', label: 'Conditions' },
]

/** Coque du studio : en-tête et onglets. Chaque onglet est une page réelle. */
export default function StudioMonetShell({ title, children }: { title: string; children: ReactNode }) {
  const path = usePathname()
  return (
    <main className="min-h-screen bg-slate-50 pb-28 text-slate-900">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-4">
        <p className="text-[10px] font-black uppercase tracking-widest text-sky-600">Studio</p>
        <h1 className="font-black text-lg">{title}</h1>
      </header>
      <div className="p-4 max-w-md mx-auto space-y-4">{children}</div>
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-2 py-2 flex justify-around">
        {TABS.map((t) => {
          const active = t.href === '/dashboard/monetisation-studio' ? path === t.href : path.startsWith(t.href)
          return (
            <Link key={t.href} href={t.href} className={`px-3 py-2 rounded-xl text-xs font-black ${active ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white' : 'text-slate-500'}`}>
              {t.label}
            </Link>
          )
        })}
      </nav>
    </main>
  )
}
