'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { SITE_URL } from '@/lib/config'

/** Au retour de la page de paiement LeekPay, demande au serveur de vérifier les paiements en attente. */
export default function LeekPayReturn() {
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return
        await fetch(`${SITE_URL}/api/leekpay/verify`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        await fetch('https://www.getagriculture.store/api/moneyfusion/check', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
      } catch { /* sans réseau : on réessaiera au prochain retour */ }
    }
    document.addEventListener('visibilitychange', check)
    check()
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  return null
}
