import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ico}'],
        globIgnores: [
          'data/**',
          'audio/**',
          'splash/**',
          'mascot/**',
          'icons/apple-touch-icon-*.png',
          'icons/maskable-512.png',
          'assets/*maplibre*',
          'assets/JeepTransitMap-*',
          'assets/ChangelogPage-*',
          'assets/StudentCommunityChat-*',
          'assets/CommunityPostsPage-*',
          'assets/AnnouncementBoard-*',
          'assets/StudentFeedbackPage-*',
          'assets/ScheduleImportPage-*',
          '**/*.apk',
          '**/*.aab'
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) {
            return 'vendor-maplibre';
          }
        }
      }
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
