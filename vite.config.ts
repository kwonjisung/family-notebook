import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: '가족수첩',
        short_name: '가족수첩',
        description: '가족 정보, 기록, 여행, 구글포토 포토북',
        lang: 'ko',
        theme_color: '#f6a04d',
        background_color: '#fffaf3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // 구글/Supabase 요청은 캐시하지 않음
        navigateFallbackDenylist: [/^\/auth/],
      },
    }),
  ],
})
