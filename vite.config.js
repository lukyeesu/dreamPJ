import os from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

function getLocalSslDomains() {
  const domains = new Set(['localhost', '127.0.0.1'])
  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    for (const net of entries || []) {
      if (net && net.family === 'IPv4' && !net.internal && net.address) {
        domains.add(net.address)
      }
    }
  }
  return Array.from(domains)
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    basicSsl({
      name: 'flower2u-local-dev',
      domains: getLocalSslDomains(),
    }),
  ],

  // จัดการ Path สำหรับการ Deploy (GitHub Pages ใช้ /dreamPJ/)
  base: process.env.VERCEL || process.env.NODE_ENV !== 'production'
    ? '/'
    : '/dreamPJ/',

  server: {
    https: true,
    port: 5174,
    cors: true,
    proxy: {
      '/studio-3d-app': {
        target: 'http://127.0.0.1:5175',
        changeOrigin: true,
        ws: true,
      },
    },
  },

  build: {
    // ปรับเพดานการเตือนขนาดไฟล์เป็น 1000 kB (1MB) เพื่อความสบายตา
    chunkSizeWarningLimit: 1000,

    rollupOptions: {
      output: {
        // ฟังก์ชันจัดการแยกไฟล์ (Manual Chunking) โดยไม่ทำให้เกิด Circular Chunk
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/')
          if (!normalizedId.includes('/node_modules/')) return

          if (
            normalizedId.includes('/node_modules/react-dom/') ||
            normalizedId.includes('/node_modules/react/') ||
            normalizedId.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react'
          }
          if (
            normalizedId.includes('/node_modules/@supabase/') ||
            normalizedId.includes('/node_modules/dexie/')
          ) {
            return 'vendor-db'
          }
          if (normalizedId.includes('/node_modules/lucide-react/')) {
            return 'icons'
          }
        },
        // กำหนดรูปแบบชื่อไฟล์ให้ดูสะอาดตา (เลือกใช้ได้)
        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: 'assets/[ext]/[name]-[hash].[ext]',
      },
    },
  },
})
