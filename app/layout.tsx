import type { Metadata, Viewport } from 'next'
import { Analytics } from '@vercel/analytics/next'
import './fonts.css'
import './globals.css'
import { AppProviders } from './providers'

export const metadata: Metadata = {
  title: 'Industry',
  description: 'Industry — a social platform',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon-light-32x32.png',
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0a0a0a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const showAnalytics = process.env.VERCEL === "1"

  return (
    <html lang="en" className="bg-background">
      <body className="font-sans antialiased">
        <AppProviders>{children}</AppProviders>
        {showAnalytics ? <Analytics /> : null}
      </body>
    </html>
  )
}
