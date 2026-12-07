import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

const STUDIO3D_HOST = '127.0.0.1'
const STUDIO3D_PORT = 5175
const STUDIO3D_PREFIX = '/studio-3d-app'

const STUDIO3D_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

function isPortOpen(port, host = STUDIO3D_HOST) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host })
    let settled = false

    const finish = (open) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(open)
    }

    socket.setTimeout(400)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

async function waitForPort(port, host = STUDIO3D_HOST, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isPortOpen(port, host)) return true
    await new Promise((r) => setTimeout(r, 200))
  }
  return false
}

function redirectMissingStudio3DSlash(req, res) {
  const rawUrl = req.url || ''
  if (rawUrl === STUDIO3D_PREFIX || rawUrl.startsWith(`${STUDIO3D_PREFIX}?`)) {
    const query = rawUrl.startsWith(`${STUDIO3D_PREFIX}?`)
      ? rawUrl.slice(STUDIO3D_PREFIX.length)
      : ''
    res.statusCode = 302
    res.setHeader('Location', `${STUDIO3D_PREFIX}/${query}`)
    res.end()
    return true
  }
  return false
}

function studio3dDevBridgePlugin() {
  const rootDir = path.dirname(fileURLToPath(import.meta.url))
  const studio3dDir = path.join(rootDir, 'studio3d')
  const studio3dViteBin = path.join(studio3dDir, 'node_modules', 'vite', 'bin', 'vite.js')
  const studio3dDistDir = path.join(rootDir, 'dist', 'studio-3d-app')

  const serveStudio3DDistFallback = (req, res, next) => {
    const indexHtmlPath = path.join(studio3dDistDir, 'index.html')
    if (!fs.existsSync(indexHtmlPath)) {
      next()
      return
    }

    const rawPath = (req.url || '/').split('?')[0].split('#')[0]
    const subPathRaw = rawPath.startsWith(`${STUDIO3D_PREFIX}/`)
      ? rawPath.slice(STUDIO3D_PREFIX.length + 1)
      : ''

    let decodedSubPath = subPathRaw
    try {
      decodedSubPath = decodeURIComponent(subPathRaw)
    } catch {
      res.statusCode = 400
      res.end('Bad Request')
      return
    }

    const normalizedSubPath = decodedSubPath.replace(/^\/+/, '')
    const resolvedPath = path.resolve(studio3dDistDir, normalizedSubPath)
    const isInsideDist =
      resolvedPath === studio3dDistDir ||
      resolvedPath.startsWith(studio3dDistDir + path.sep)

    if (!isInsideDist) {
      res.statusCode = 403
      res.end('Forbidden')
      return
    }

    let targetFile = null
    if (normalizedSubPath) {
      try {
        if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
          targetFile = resolvedPath
        }
      } catch {
        targetFile = null
      }
    }

    if (!targetFile) {
      if (!normalizedSubPath || !path.extname(normalizedSubPath)) {
        targetFile = indexHtmlPath
      } else {
        res.statusCode = 404
        res.end('Not Found')
        return
      }
    }

    const ext = path.extname(targetFile).toLowerCase()
    const contentType = STUDIO3D_MIME_TYPES[ext] || 'application/octet-stream'
    res.statusCode = 200
    res.setHeader('Content-Type', contentType)

    const stream = fs.createReadStream(targetFile)
    stream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500
      }
      res.end()
    })
    stream.pipe(res)
  }

  return {
    name: 'studio3d-dev-bridge',
    configureServer(server) {
      let child = null
      let portUpUntil = 0

      const stopChild = () => {
        if (!child) return
        const proc = child
        child = null
        portUpUntil = 0
        try {
          proc.kill()
        } catch {
          // ignore cleanup errors
        }
      }

      server.httpServer?.once('close', stopChild)
      process.once('exit', stopChild)
      process.once('SIGINT', stopChild)
      process.once('SIGTERM', stopChild)

      let bootPromise = (async () => {
        if (await isPortOpen(STUDIO3D_PORT, STUDIO3D_HOST)) {
          portUpUntil = Date.now() + 2000
          return true
        }
        if (!fs.existsSync(studio3dViteBin)) {
          return false
        }

        const proc = spawn(
          process.execPath,
          [
            studio3dViteBin,
            '--port',
            String(STUDIO3D_PORT),
            '--strictPort',
            '--host',
            STUDIO3D_HOST,
          ],
          {
            cwd: studio3dDir,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          }
        )
        child = proc
        proc.stdout?.resume()
        proc.stderr?.resume()

        let resolveEarlyExit
        const earlyExitPromise = new Promise((resolve) => {
          resolveEarlyExit = resolve
        })

        proc.once('error', () => {
          if (child === proc) child = null
          portUpUntil = 0
          resolveEarlyExit(false)
        })
        proc.once('exit', () => {
          if (child === proc) child = null
          portUpUntil = 0
          resolveEarlyExit(false)
        })

        const ready = await Promise.race([
          waitForPort(STUDIO3D_PORT, STUDIO3D_HOST, 15000),
          earlyExitPromise,
        ])

        if (ready) {
          portUpUntil = Date.now() + 2000
        }
        return ready
      })().finally(() => {
        bootPromise = null
      })

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || ''
        const isStudio3DRoute =
          rawUrl === STUDIO3D_PREFIX ||
          rawUrl.startsWith(`${STUDIO3D_PREFIX}?`) ||
          rawUrl.startsWith(`${STUDIO3D_PREFIX}/`)

        if (!isStudio3DRoute) {
          next()
          return
        }

        if (redirectMissingStudio3DSlash(req, res)) {
          return
        }

        if (bootPromise) {
          await bootPromise
        }

        let up = Date.now() < portUpUntil
        if (!up) {
          up = await isPortOpen(STUDIO3D_PORT, STUDIO3D_HOST)
          if (up) {
            portUpUntil = Date.now() + 2000
          }
        }

        if (up) {
          next()
          return
        }

        serveStudio3DDistFallback(req, res, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (redirectMissingStudio3DSlash(req, res)) {
          return
        }
        next()
      })
    },
  }
}

function getLocalSslDomains() {
  const domains = new Set(['localhost', '127.0.0.1'])
  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    for (const netInfo of entries || []) {
      if (netInfo && netInfo.family === 'IPv4' && !netInfo.internal && netInfo.address) {
        domains.add(netInfo.address)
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
    studio3dDevBridgePlugin(),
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
