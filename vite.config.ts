import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { cloudflare } from '@cloudflare/vite-plugin'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), ...(command === 'build' ? [cloudflare()] : [])],
  server: {
    port: 5173,
    proxy: {
      '/api/sanity': {
        target: 'https://v8a53peq.api.sanity.io',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\/sanity/, '/v2025-01-01/data/query/production'),
      },
      '/api': {
        target: 'https://inferno.dhanushags01.workers.dev',
        changeOrigin: true,
      },
    },
  },
}))
