'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function BottomNav() {
  const pathname = usePathname()

  // 🚀 PAGES OÙ LA NAV NE DOIT PAS S'AFFICHER
  const hiddenRoutes = [
    '/', 
    '/login', 
    '/signup', 
    '/onboarding', 
    '/forgot-password',
    '/offline',
    '/conditions',
    '/confidentialite',
    '/dashboard/reseau', // On cache sur la page réseau (demandé précédemment)
  ]

  // Sections entières où la nav est cachée (ex: messagerie plein écran)
  const hiddenPrefixes = ['/dashboard/messages', '/series', '/fil']

  // Si on est sur une page qui cache la nav, on retourne null
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  if (hiddenRoutes.includes(path)) return null
  if (hiddenPrefixes.some((p) => path === p || path.startsWith(p + '/'))) return null

  const navItems = [
    { href: '/dashboard', label: 'Accueil', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
    )},
    { href: '/dashboard/reseau', label: 'Réseau', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" /></svg>
    )},
    { href: '/series', label: 'Formations', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
    )},
    { href: '/dashboard/taches', label: 'Tâches', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
    )},
    { href: '/dashboard/profil', label: 'Profil', icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
    )},
  ]

  return (
    <>
    {/* Espace réservé : évite que le contenu passe sous la barre (seulement quand elle est visible) */}
    <div aria-hidden className="md:hidden" style={{ height: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' }} />
    <nav
      className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-2 pt-3 flex justify-around items-start z-50 md:hidden shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
    >
      {navItems.map((item) => {
        const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
        return (
          <Link 
            key={item.href} 
            href={item.href} 
            className={`flex flex-col items-center gap-1 flex-1 py-1 transition-all duration-200 ${
              isActive ? 'text-sky-600 scale-105' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            {item.icon}
            <span className={`text-[10px] ${isActive ? 'font-black' : 'font-medium'}`}>{item.label}</span>
          </Link>
        )
      })}
    </nav>
    </>
  )
}
