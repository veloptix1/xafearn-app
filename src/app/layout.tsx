import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import BottomNav from '@/components/BottomNav'
import AndroidBackHandler from '@/components/AndroidBackHandler'
import NetworkStatus from '@/components/NetworkStatus'
import WebPopupGate from '@/components/WebPopupGate'
import PushNotificationSetup from '@/components/PushNotificationSetup'
import DeepLinkHandler from '@/components/DeepLinkHandler'
import AlertToastHost from '@/components/AlertToastHost'
import LeekPayReturn from '@/components/LeekPayReturn'
import MaintenanceGate from '@/components/MaintenanceGate'
import UserNotices from '@/components/UserNotices'
import ErrorReporter from '@/components/ErrorReporter'
import AppUpdateGate from '@/components/AppUpdateGate'
import { THEME_INIT_SCRIPT } from '@/lib/theme'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'XAFEARN - Gagne de l\'argent en ligne',
  description: 'La plateforme qui te permet de gagner de l\'argent en ligne.',
  manifest: '/manifest.webmanifest',
  applicationName: 'XAFEARN',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: { capable: true, title: 'XAFEARN', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0284c7',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${inter.className} bg-slate-50`}>
        <NetworkStatus />
        <WebPopupGate><AppUpdateGate /></WebPopupGate>
        <AndroidBackHandler />
        <WebPopupGate><PushNotificationSetup /></WebPopupGate>
        <DeepLinkHandler />
        <WebPopupGate><AlertToastHost /></WebPopupGate>
        <LeekPayReturn />
        <MaintenanceGate />
        <WebPopupGate><UserNotices /></WebPopupGate>
        <WebPopupGate><ErrorReporter /></WebPopupGate>
        {children}
        <BottomNav />
      </body>
    </html>
  )
}
