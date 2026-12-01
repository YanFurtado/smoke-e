// Testes das Edge Functions fiscais: npx vitest run --config supabase/functions/fiscal-comum/vitest.config.ts
// (o vite.config.ts da raiz só inclui src/ e tests/unit/; pedido ao orquestrador para incluir esta pasta no npm test).
import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  test: {
    root: fileURLToPath(new URL('..', import.meta.url)),
    include: ['fiscal-*/**/*.test.ts'],
    environment: 'node',
    globals: true,
  },
})
