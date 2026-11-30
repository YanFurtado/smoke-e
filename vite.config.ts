/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@testes': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  optimizeDeps: { include: ['@supabase/supabase-js', 'react', 'react-dom', 'react-router-dom'] },
  server: { port: 5173, strictPort: false, watch: { ignored: ['**/.claude/**', '**/tests/capturas/**', '**/test-results/**'] } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.{ts,tsx}'],
  },
})
