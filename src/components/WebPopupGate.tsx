'use client'

import { useEffect, useState } from 'react'

/**
 * Sur le web, après une inscription, aucun pop-up n'est affiché :
 * le membre doit d'abord télécharger l'application. Dans l'application installée, tout reste normal.
 */
export default function WebPopupGate({ children }: { children: React.ReactNode }) {
  const [hide, setHide] = useState(false)

  useEffect(() => {
    let native = false
    try {
      // import dynamique : évite tout souci côté serveur
      import('@capacitor/core').then(({ Capacitor }) => {
        native = Capacitor.isNativePlatform()
        setHide(!native && sessionStorage.getItem('xa_post_signup') === '1')
      })
    } catch {
      setHide(sessionStorage.getItem('xa_post_signup') === '1')
    }
  }, [])

  if (hide) return null
  return <>{children}</>
}
