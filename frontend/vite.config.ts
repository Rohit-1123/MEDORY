import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The production build is served by FastAPI from the same origin, so the app only ever calls `/api/...`.
// In dev, Vite proxies /api to the local FastAPI server (development convenience only).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 127.0.0.1, not "localhost": Node may resolve localhost to ::1 while uvicorn listens on IPv4 only.
    // Keep the browser's original Host header. The API rejects cross-site writes by comparing Origin with Host,
    // so rewriting Host to 127.0.0.1:8000 (changeOrigin) makes every POST from localhost:5173 look cross-site.
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false, xfwd: true } },
  },
})
