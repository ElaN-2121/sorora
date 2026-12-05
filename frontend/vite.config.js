import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const API_PATH =
  /\/(?:api\/)?(?:auth|me|contacts|escalation|alerts|checkins|chat|services|referrals|reports|consents|sim-sms|areas|analytics|dev)(?:\/|$)/

function isPublicServicesList({ request, url }) {
  if (
    request.method !== 'GET' ||
    request.mode === 'navigate' ||
    request.headers.has('Authorization') ||
    request.headers.get('X-Offline-Save') !== 'enabled'
  ) return false
  return /\/services\/?$/.test(url.pathname)
}

function isApiRequest({ request, url }) {
  if (request.mode === 'navigate') return false
  return API_PATH.test(url.pathname)
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Calculator',
        short_name: 'Calculator',
        description: 'Calculator',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/calc',
        scope: '/',
        lang: 'en',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        cacheId: 'shell',
        globPatterns: ['**/*.{js,css,html,svg,ico,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: isPublicServicesList,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'public-list',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 1,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: isApiRequest,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
})
