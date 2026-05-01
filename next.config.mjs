import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const widgetScriptSources = [
  'https://s3.tradingview.com',
  'https://files.coinmarketcap.com',
  'https://platform.twitter.com',
  'https://www.threads.net',
  'https://www.tiktok.com',
  'https://*.ttwstatic.com',
]

const widgetFrameSources = [
  'https://*.tradingview.com',
  'https://tradingview.com',
  'https://www.youtube.com',
  'https://www.youtube-nocookie.com',
  'https://platform.twitter.com',
  'https://syndication.twitter.com',
  'https://*.twitter.com',
  'https://*.x.com',
  'https://www.threads.net',
  'https://threads.net',
  'https://www.threads.com',
  'https://threads.com',
  'https://rutube.ru',
  'https://www.tiktok.com',
  'https://*.tiktok.com',
  'https://vk.com',
  'https://vkvideo.ru',
]

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https://*.ttwstatic.com",
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${widgetScriptSources.join(' ')}`,
  `frame-src 'self' ${widgetFrameSources.join(' ')}`,
  "connect-src 'self' http: https: ws: wss:",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        ],
      },
    ]
  },
}

export default nextConfig
