'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { createClient } from '@/lib/supabase/client'
import { PUSH_TOKEN_KEY } from '@/lib/push'

/**
 * Notifications push natives (Firebase Cloud Messaging) pour l'app Android.
 * - demande l'autorisation, récupère le jeton du téléphone et le rattache au compte connecté
 * - affiche un bandeau si une notification arrive pendant que l'app est ouverte
 * - ouvre le bon écran quand on touche une notification
 * Ne fait rien dans un navigateur (le site web a son propre système).
 */
export default function PushNotificationSetup() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [banner, setBanner] = useState<{ title: string; body: string; url?: string } | null>(null)

  // Le bandeau disparaît tout seul après 5 secondes
  useEffect(() => {
    if (!banner) return
    const id = setTimeout(() => setBanner(null), 5000)
    return () => clearTimeout(id)
  }, [banner])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    // Sans google-services.json, l'appel natif register() fait planter l'application :
    // on n'active donc les notifications que si le build l'a confirmé (voir android-build.yml).
    if (process.env.NEXT_PUBLIC_PUSH_ENABLED !== 'true') return

    let disposed = false
    const handles: PluginListenerHandle[] = []

    const saveToken = async (token: string) => {
      try {
        localStorage.setItem(PUSH_TOKEN_KEY, token)
      } catch {}
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) return // enregistré dès la connexion
      await supabase.rpc('register_device_token', { p_token: token, p_platform: Capacitor.getPlatform() })
    }

    const ensureRegistered = async () => {
      try {
        let perm = await PushNotifications.checkPermissions()
        if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
          perm = await PushNotifications.requestPermissions()
        }
        if (perm.receive !== 'granted') return
        await PushNotifications.register()
      } catch (e) {
        console.warn('Push: enregistrement impossible', e)
      }
    }

    ;(async () => {
      const add = async (p: Promise<PluginListenerHandle>) => {
        const h = await p
        if (disposed) h.remove()
        else handles.push(h)
      }

      await add(PushNotifications.addListener('registration', (t) => void saveToken(t.value)))
      await add(PushNotifications.addListener('registrationError', (e) => console.warn('Push: erreur', e)))
      await add(
        PushNotifications.addListener('pushNotificationReceived', (n) => {
          // App ouverte : Android n'affiche pas de notification système, on montre un bandeau non bloquant
          const url = n.data?.url
          setBanner({ title: n.title ?? 'XAFEARN', body: n.body ?? '', url: typeof url === 'string' ? url : undefined })
        })
      )
      await add(
        PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
          const url = a.notification.data?.url
          if (typeof url === 'string' && url.startsWith('/')) router.push(url)
        })
      )

      await PushNotifications.createChannel({
        id: 'default',
        name: 'Notifications XAFEARN',
        description: 'Messages, gains, retraits et validations',
        importance: 5,
        visibility: 1,
        vibration: true,
      }).catch(() => {})
    })()

    // Enregistre le téléphone à l'ouverture de l'app (déjà connecté) et à chaque connexion
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) void ensureRegistered()
    })

    return () => {
      disposed = true
      sub.subscription.unsubscribe()
      handles.forEach((h) => h.remove())
    }
  }, [supabase, router])

  if (!banner) return null
  return (
    <button
      type="button"
      onClick={() => {
        if (banner.url && banner.url.startsWith('/')) router.push(banner.url)
        setBanner(null)
      }}
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[500] w-[calc(100%-1.5rem)] max-w-sm text-left bg-slate-900 text-white rounded-2xl shadow-2xl px-4 py-3 border border-white/10 animate-in slide-in-from-top-4 fade-in duration-300"
    >
      <p className="text-sm font-black leading-tight">🔔 {banner.title}</p>
      {banner.body && <p className="text-xs text-slate-300 mt-0.5 leading-snug">{banner.body}</p>}
    </button>
  )
}
