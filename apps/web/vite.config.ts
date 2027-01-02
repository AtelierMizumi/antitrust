import { networkInterfaces } from 'node:os'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { pickLanAddress } from './lanAddress.ts'

const PORT = 5173
const EDGE = 'http://127.0.0.1:8787'

// `vite --mode lan` opens the dev server to the local network (see `pnpm dev:lan`).
export default defineConfig(({ mode }) => {
  const lan = mode === 'lan'
  const address = lan ? pickLanAddress(networkInterfaces()) : undefined
  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_LAN_ORIGIN': JSON.stringify(address ? `http://${address}:${PORT}` : ''),
    },
    server: {
      host: lan ? '0.0.0.0' : undefined,
      port: PORT,
      strictPort: lan,
      proxy: {
        '/rooms': { target: EDGE, ws: true, changeOrigin: true },
        '/turn': { target: EDGE, changeOrigin: true },
        '/health': { target: EDGE, changeOrigin: true },
      },
    },
  }
})
