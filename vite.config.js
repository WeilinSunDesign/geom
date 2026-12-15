import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import './lib/load-env.js'
import { createApiApp } from './lib/app.js'

export default defineConfig({
  plugins: [react(), {
    name: 'local-ai-api',
    configureServer(server) { server.middlewares.use(createApiApp()) },
    configurePreviewServer(server) { server.middlewares.use(createApiApp()) },
  }],
})
