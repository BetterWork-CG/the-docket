import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import net from 'node:net'
import { DEV_SERVER_PORT, devServerPorts } from './shared/devServerPorts.mjs'

const apiPort = Number(process.env.API_PORT || 8787)
// Only React's exact development preamble may run inline; arbitrary inline scripts stay blocked.
const refreshHash = createHash('sha256').update(react.preambleCode.replace('__BASE__', '/')).digest('base64')
const developmentCsp = (devPort) => [
  "default-src 'self'",
  `script-src 'self' 'sha256-${refreshHash}'`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' blob: data: http://127.0.0.1:${apiPort} http://localhost:${apiPort}`,
  "media-src 'self' blob: data:",
  `connect-src 'self' http://127.0.0.1:${apiPort} http://localhost:${apiPort} ws://localhost:${devPort} ws://127.0.0.1:${devPort} https://icanhazdadjoke.com https://v2.jokeapi.dev`,
  `frame-src 'self' blob: http://127.0.0.1:${apiPort} http://localhost:${apiPort}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"
].join('; ')

const isPortFree = (port) => new Promise((resolve) => {
  const probe = net.createServer()
  probe.once('error', () => resolve(false))
  probe.once('listening', () => probe.close(() => resolve(true)))
  probe.listen(port, 'localhost')
})

// Prefer 5173; if it is taken, use the next free port in the shared dev range so the
// API's allowed origins and Electron's dev URL check still match.
const pickDevPort = async () => {
  for (const port of devServerPorts()) {
    if (await isPortFree(port)) {
      if (port !== DEV_SERVER_PORT) console.warn(`[vite] Port ${DEV_SERVER_PORT} is in use; using ${port} instead.`)
      return port
    }
  }
  const ports = devServerPorts()
  throw new Error(`[vite] Ports ${ports[0]}-${ports.at(-1)} are all in use. Stop another dev server and try again.`)
}

// https://vitejs.dev/config/
export default defineConfig(async ({ command, isPreview }) => {
  const devPort = command === 'serve' && !isPreview ? await pickDevPort() : DEV_SERVER_PORT
  return {
    server: {
      port: devPort,
      strictPort: true,
      headers: { "Content-Security-Policy": developmentCsp(devPort) },
      watch: {
        ignored: [
          "**/release/**",
          "**/dist/**",
          "**/build/icons/**"
        ]
      },
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${apiPort}`,
          changeOrigin: true
        }
      }
    },
    build: {
      cssMinify: "esbuild"
    },
    css: {
      preprocessorOptions: {
        scss: {
          api: 'modern-compiler',
          silenceDeprecations: ["legacy-js-api"] // or "modern"
        }
      }},
    plugins: [react()],
  }
})
