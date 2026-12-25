'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function AdminOverviewPage() {
  const supabase = createClient()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState([
    { label: 'Utilisateurs', value: 0, color: 'bg-sky-500', href: '/dashboard/admin/utilisateurs', icon: '👥' },
    { label: 'Annonces en attente', value: 0, color: 'bg-amber-500', href: '/dashboard/admin/annonces', icon: '📢' },
    { label: 'Preuves en attente', value: 0, color: 'bg-purple-500', href: '/dashboard/admin/preuves', icon: '🎥' },
    { label: 'Retraits en attente', value: 0, color: 'bg-emerald-500', href: '/dashboard/admin/retraits', icon: '💸' },
  ])

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.push('/login')
      
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      if (!profile || (profile.role !== 'admin' && !profile.is_admin)) return router.push('/dashboard')

      const { data: campaigns } = await supabase.from('campaigns').select('*')
      const { data: submissions } = await supabase.from('ad_submissions').select('*')
      const { data: users } = await supabase.from('profiles').select('*')
      const { data: withdrawals } = await supabase.from('withdrawals').select('*').eq('status', 'pending')

      setStats([
        { label: 'Utilisateurs', value: users?.length || 0, color: 'bg-sky-500', href: '/dashboard/admin/utilisateurs', icon: '👥' },
        { label: 'Annonces en attente', value: campaigns?.filter(c => c.status === 'pending').length || 0, color: 'bg-amber-500', href: '/dashboard/admin/annonces', icon: '📢' },
        { label: 'Preuves en attente', value: submissions?.filter(s => s.status === 'pending').length || 0, color: 'bg-purple-500', href: '/dashboard/admin/preuves', icon: '🎥' },
        { label: 'Retraits en attente', value: withdrawals?.length || 0, color: 'bg-emerald-500', href: '/dashboard/admin/retraits', icon: '💸' },
      ])
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return <div className="text-center py-20 text-slate-500">Chargement...</div>

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-black text-slate-900">Vue d'ensemble</h2>
        <Link href="/dashboard/admin" className="px-4 py-2 bg-white border border-slate-200 text-slate-600 text-xs font-bold rounded-xl shadow-sm hover:bg-slate-50 transition flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
          Rafraîchir
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map(stat => (
          <Link key={stat.label} href={stat.href} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-lg hover:border-sky-300 transition group">
            <div className={`w-10 h-10 ${stat.color} rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md group-hover:scale-110 transition`}>
              {stat.icon}
            </div>
            <p className="text-3xl font-black text-slate-900">{stat.value}</p>
            <p className="text-[10px] font-bold text-slate-500 uppercase mt-1">{stat.label}</p>
          </Link>
        ))}
      </div>

      <Link href="/dashboard/admin/controle" className="block bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 rounded-3xl p-5 text-white shadow-lg active:scale-[0.99] transition">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center text-2xl">🛰️</div>
          <div className="flex-1">
            <p className="font-black text-lg">Tour de contrôle</p>
            <p className="text-xs text-slate-300">Activité en direct, comptes suspects, restrictions et santé du site.</p>
          </div>
          <span className="text-2xl text-slate-400">›</span>
        </div>
      </Link>

      <div className="grid grid-cols-2 gap-4">
        <Link href="/dashboard/admin/paiements" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-indigo-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">💳</div>
          <p className="font-black text-slate-900 text-sm">Paiements</p>
          <p className="text-[11px] text-slate-500 mt-0.5">LeekPay, SoleasPay, lien</p>
        </Link>
        <Link href="/dashboard/admin/emails" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-rose-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">✉️</div>
          <p className="font-black text-slate-900 text-sm">Emails</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Envoyer à tes utilisateurs</p>
        </Link>
        <Link href="/dashboard/admin/minage" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">⛏️</div>
          <p className="font-black text-slate-900 text-sm">Minage</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Réglages, pause, stats</p>
        </Link>
        <Link href="/dashboard/admin/formations" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">🎓</div>
          <p className="font-black text-slate-900 text-sm">Formations</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Valider, régler, suivre</p>
        </Link>
        <Link href="/dashboard/admin/market" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">🛒</div>
          <p className="font-black text-slate-900 text-sm">Market</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Annonces, litiges, réglages</p>
        </Link>
        <Link href="/dashboard/admin/versions" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">📲</div>
          <p className="font-black text-slate-900 text-sm">Versions</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Mises à jour, téléchargement</p>
        </Link>
        <Link href="/dashboard/admin/recharges" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">💳</div>
          <p className="font-black text-slate-900 text-sm">Recharges</p>
          <p className="text-[11px] text-slate-500 mt-0.5">SoleasPay, validations</p>
        </Link>
        <Link href="/dashboard/admin/nettoyage" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">🧹</div>
          <p className="font-black text-slate-900 text-sm">Nettoyage</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Conservation des données</p>
        </Link>
        <Link href="/dashboard/admin/signalements" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">🚩</div>
          <p className="font-black text-slate-900 text-sm">Signalements</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Messages signalés</p>
        </Link>
        <Link href="/dashboard/admin/economie" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">💰</div>
          <p className="font-black text-slate-900 text-sm">Économie</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Gains, cagnottes, réglages</p>
        </Link>
        <Link href="/dashboard/admin/maintenance" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Maintenance</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Fermer l’app, message, inscriptions</p>
        </Link>
        <Link href="/dashboard/admin/popups" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Pop-ups</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Messages affichés aux membres</p>
        </Link>
        <Link href="/dashboard/admin/mf-paiements" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Paiements MoneyFusion</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Confirmer les paiements reçus</p>
        </Link>
        <Link href="/dashboard/admin/parrainage" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Parrainage</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Qui a invité qui, paliers</p>
        </Link>
        <Link href="/dashboard/admin/monnaies" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Monnaies</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Taux d’affichage XAF, XOF, CDF</p>
        </Link>
        <Link href="/dashboard/admin/monetisation" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Monétisation</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Conditions et décisions</p>
        </Link>
        <Link href="/dashboard/admin/revenus-monetisation" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Revenus monétisation</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Bonus, plafonds, paiements</p>
        </Link>
        <Link href="/dashboard/admin/marche-vedette" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">!</div>
          <p className="font-black text-slate-900 text-sm">Market : à la une</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Annonces mises en avant</p>
        </Link>
        <Link href="/dashboard/admin/canaux" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">$</div>
          <p className="font-black text-slate-900 text-sm">Canaux de paiement</p>
          <p className="text-[11px] text-slate-500 mt-0.5">SoleasPay et LeekPay : pays et réseaux</p>
        </Link>
        <Link href="/dashboard/admin/activations" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">✓</div>
          <p className="font-black text-slate-900 text-sm">Activations</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Valider les activations Premium</p>
        </Link>
        <Link href="/dashboard/admin/cyber" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">{'>_'}</div>
          <p className="font-black text-slate-900 text-sm">Cyber Lab</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Univers sécurité, activation, niveaux</p>
        </Link>
        <Link href="/dashboard/admin/suppression" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm active:bg-slate-50 transition">
          <div className="w-10 h-10 bg-amber-500 rounded-xl mb-3 flex items-center justify-center text-white text-lg shadow-md">🗑️</div>
          <p className="font-black text-slate-900 text-sm">Contenus</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Suppression définitive, notifications</p>
        </Link>
      </div>

      <div className="bg-gradient-to-br from-sky-500 to-blue-600 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl transform translate-x-10 -translate-y-10"></div>
        <h3 className="font-bold text-lg mb-2 relative z-10">Bienvenue Admin 👋</h3>
        <p className="text-sky-100 text-sm relative z-10">Gère ta plateforme depuis les onglets en haut.</p>
      </div>
    </div>
  )
}
