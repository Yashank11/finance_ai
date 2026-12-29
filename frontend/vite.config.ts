import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages serves the build from /finance_ai/; the dev server runs at the root.
// During development /api is proxied to the FastAPI backend on 8011. A static build needs
// VITE_API_BASE pointing at a deployed backend.
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  base: command === 'build' ? '/finance_ai/' : '/',
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8011', changeOrigin: true } },
  },
}))
