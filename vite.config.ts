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
        theme_color: '#141428',
        background_color: '#141428',
        display: 'standalone',
        start_url: '/',
        // 아이콘 길게 누르면 '쏙' 바로가기
        shortcuts: [{ name: '쏙', short_name: '쏙', description: '문서·사진 바로 찍기', url: '/ssok', icons: [{ src: 'icon-ssok-192.png', sizes: '192x192', type: 'image/png' }] }],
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
