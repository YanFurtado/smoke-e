/*
  Para os testes de ponta a ponta das telas da loja: a moldura só mostra uma tela da vitrine com o 18+
  confirmado (senão aparece a E01 no lugar). Chame antes do page.goto:

    import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'
    test.beforeEach(async ({ page }) => {
      await prepararLoja(page)                    // 18+ confirmado
      await prepararLoja(page, { sigla: 'pnz' })  // e a PNZ como loja escolhida (/loja vai direto para ela)
      // o aviso de cookies já vem respondido ('essenciais'); { cookies: null } deixa o aviso aparecer
      await page.goto('/loja/pnz/ajuda/trocas')
    })

  Também responde loja_lojas e loja_categorias sem ir ao banco (para quando dados.ts passar do stub para
  src/lib/rpc). O localStorage é regravado a cada carregamento de página.
*/
import type { Page } from '@playwright/test'
import { simularRpc } from '@testes/e2e/utilitarios/teste'
import { CATEGORIAS_EXEMPLO, LOJAS_EXEMPLO } from './stub-rpc'

export async function prepararLoja(page: Page, opcoes: { idade?: boolean; sigla?: 'pnz' | 'lem'; cookies?: 'todos' | 'essenciais' | null } = {}) {
  const { idade = true, sigla, cookies = 'essenciais' } = opcoes
  await page.addInitScript(
    ([idade, sigla, cookies]) => {
      if (idade) localStorage.setItem('smokehouse.loja.idade', JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
      if (sigla) localStorage.setItem('smokehouse.loja.sigla', JSON.stringify(sigla))
      if (cookies) localStorage.setItem('smokehouse.loja.cookies', JSON.stringify(cookies))
    },
    [idade, sigla ?? null, cookies] as const,
  )
  await simularRpc(page, 'loja_lojas', LOJAS_EXEMPLO)
  await simularRpc(page, 'loja_categorias', CATEGORIAS_EXEMPLO)
}
