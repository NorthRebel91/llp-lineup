import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // relative Pfade, damit die App auch unter einem Unterordner (GitHub Pages) läuft
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'icon-180.png', 'logo.png', 'jersey-white.png', 'jersey-black.png'],
      manifest: {
        name: 'Lakeland Pirates – Trainingsteams',
        short_name: 'LLP Teams',
        description: 'Trainingsteams für das Eishockey-Training fair einteilen',
        lang: 'de',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0d0d0d',
        theme_color: '#ffc700',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
