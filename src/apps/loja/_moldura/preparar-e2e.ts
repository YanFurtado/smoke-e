/*
  Para os testes de ponta a ponta das telas da loja: a moldura só mostra uma tela da vitrine com o 18+
  confirmado (senão aparece a E01 no lugar). Chame antes do page.goto:

    import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'
    test.beforeEach(async ({ page }) => {
      await prepararLoja(page)                    // 18+ confirmado
      await prepararLoja(page, { sigla: 'pnz' })  // e a PNZ como loja escolhida (/loja vai direto para ela)
      await page.goto('/loja/pnz/ajuda/trocas')
    })
*/
import type { Page } from '@playwright/test'

export async function prepararLoja(page: Page, opcoes: { idade?: boolean; sigla?: 'pnz' | 'lem' } = {}) {
  const { idade = true, sigla } = opcoes
  await page.addInitScript(
    ([idade, sigla]) => {
      if (idade) localStorage.setItem('smokehouse.loja.idade', JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
      if (sigla) localStorage.setItem('smokehouse.loja.sigla', JSON.stringify(sigla))
    },
    [idade, sigla ?? null] as const,
  )
}
