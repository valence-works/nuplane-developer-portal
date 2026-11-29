import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.PORTAL_API_URL ?? 'http://localhost:5316'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.PORT ?? 5315),
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '/auth', '/signin-oidc', '/signout-callback-oidc'].map(path => [path, { target: backend, changeOrigin: false }]),
    ),
  },
})
