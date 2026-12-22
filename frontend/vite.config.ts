import { copyFileSync, createReadStream, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** The neural-net runtimes ship as npm packages; serve their wasm from there instead of committing 34 MB. */
function runtimes(): Plugin {
  const from: Record<string, string> = {
    'litert_wasm_internal.js': '@litertjs/core/wasm', 'litert_wasm_internal.wasm': '@litertjs/core/wasm',
    'litert_wasm_compat_internal.js': '@litertjs/core/wasm', 'litert_wasm_compat_internal.wasm': '@litertjs/core/wasm',
    'text_wasm_internal.js': '@mediapipe/tasks-text/wasm', 'text_wasm_internal.wasm': '@mediapipe/tasks-text/wasm',
  }
  const file = (name: string) => resolve('node_modules', from[name], name)
  let out = 'dist'
  return {
    name: 'runtimes',
    configResolved(c) { out = resolve(c.root, c.build.outDir) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].match(/\/wasm\/([\w.]+)$/)?.[1]
        if (!name || !from[name] || !existsSync(file(name))) return next()
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
        createReadStream(file(name)).pipe(res)
      })
    },
    closeBundle() {
      mkdirSync(join(out, 'wasm'), { recursive: true })
      for (const name of Object.keys(from)) copyFileSync(file(name), join(out, 'wasm', name))
    },
  }
}

export default defineConfig({
  // A portable build (relative paths, #routes) can be opened from any folder or host.
  base: process.env.PORTABLE ? './' : '/',
  define: { __PORTABLE__: JSON.stringify(!!process.env.PORTABLE) },
  plugins: [react(), runtimes()],
  build: { chunkSizeWarningLimit: 900 },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/media': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },
})
