import { defineConfig } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Ponta a ponta do PDV e da loja (QA-01). Como rodar: tests/README.md.
 *
 * Três projetos, um por largura: celular 390, tablet 1180 (os dois com toque) e computador 1440.
 * Testes: tests/e2e/**\/*.spec.ts (roteiros do pdv-qa) e src/apps/**\/*.e2e.ts (testes de cada tela, na pasta dela).
 *
 * Servidor: sobe `npm run dev` numa porta livre, só para esta rodada, para nunca testar o código de outro
 * worktree que esteja com o Vite aberto. Para usar um servidor já aberto: PDV_URL=http://localhost:5173 npm run e2e
 */

const RAIZ = path.dirname(fileURLToPath(import.meta.url))
const raizRegex = RAIZ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const urlExterna = process.env.PDV_URL
if (!urlExterna && !process.env.PDV_PORTA) {
  // Os workers do Playwright herdam esta variável, então todos usam a mesma porta.
  process.env.PDV_PORTA = execFileSync(process.execPath, [
    '-e',
    "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port));s.close()})",
  ]).toString()
}
const baseURL = urlExterna ?? `http://127.0.0.1:${process.env.PDV_PORTA}`

export default defineConfig({
  testDir: RAIZ,
  testMatch: [
    new RegExp(`^${raizRegex}/tests/e2e/.+\\.spec\\.ts$`),
    new RegExp(`^${raizRegex}/src/apps/.+\\.e2e\\.ts$`),
  ],
  testIgnore: [new RegExp(`^${raizRegex}/(node_modules|smokehouse-ecommerce|pdv|\\.claude|Claude outputs|dist)/`)],
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'pt-BR',
    timezoneId: 'America/Recife',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'celular',
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
    },
    {
      name: 'tablet',
      use: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
    },
    {
      name: 'computador',
      use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    },
  ],
  webServer: urlExterna
    ? undefined
    : {
        command: `npm run dev -- --host 127.0.0.1 --port ${process.env.PDV_PORTA} --strictPort`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
        stdout: 'ignore',
        stderr: 'pipe',
      },
})
