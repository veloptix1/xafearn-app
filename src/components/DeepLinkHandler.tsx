'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function DeepLinkHandler() {
  const router = useRouter()

  useEffect(() => {
    const isCapacitor = typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.()
    if (!isCapacitor) return

    let listener: any = null

    async function setupListener() {
      try {
        const { App } = await import('@capacitor/app')
        listener = await App.addListener('appUrlOpen', (data: { url: string }) => {
          console.log('Deep link reçu:', data.url)

          // Lien web du site (getagriculture.store/...) : on ouvre la page correspondante dans l'app
          try {
            const u = new URL(data.url)
            if (u.hostname === 'getagriculture.store' || u.hostname === 'www.getagriculture.store') {
              const target = `${u.pathname}${u.search}${u.hash}`
              router.push(target === '/' ? '/dashboard' : target)
              return
            }
          } catch { /* lien non standard */ }

          if (data.url.includes('checkout')) {
            setTimeout(() => {
              router.push('/dashboard/reseau')
              window.location.reload()
            }, 2000)
          }
        })
      } catch (e) {
        console.log('Capacitor App non disponible')
      }
    }

    setupListener()

    return () => {
      if (listener) listener.remove()
    }
  }, [router])

  return null
}
