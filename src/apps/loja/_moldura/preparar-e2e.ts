/*
  Para os testes de ponta a ponta das telas da loja. A moldura só mostra uma tela da vitrine com o 18+
  confirmado (senão aparece a E01 no lugar) e, depois do 18+, lê o banco (loja_lojas, loja_categorias e,
  nas telas de produto, loja_catalogo). Chame antes do page.goto:

    import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'
    test.beforeEach(async ({ page }) => {
      await prepararLoja(page)                    // 18+ confirmado, aviso de cookies respondido, leituras simuladas
      await prepararLoja(page, { sigla: 'pnz' })  // e a PNZ como loja escolhida (/loja vai direto para ela)
      // { cookies: null } deixa o aviso de cookies aparecer; { idade: false } deixa a E01 aparecer
      await page.goto('/loja/pnz/ajuda/trocas')
    })

  As respostas são as de exemplo (exemplos-rpc.ts, iguais aos dados de teste do banco). Devolve as listas de
  chamadas de cada RPC, para conferir os argumentos. O localStorage é regravado a cada carregamento de página.
*/
import type { Page } from '@playwright/test'
import { simularRpc } from '@testes/e2e/utilitarios/teste'
import { catalogoExemplo, categoriasExemplo, filtrarCatalogo, LOJAS_EXEMPLO } from './exemplos-rpc'

export interface OpcoesPrepararLoja {
  idade?: boolean
  sigla?: 'pnz' | 'lem'
  cookies?: 'todos' | 'essenciais' | null
}

export async function prepararLoja(page: Page, opcoes: OpcoesPrepararLoja = {}) {
  const { idade = true, sigla, cookies = 'essenciais' } = opcoes
  await page.addInitScript(
    ([idade, sigla, cookies]) => {
      if (idade) localStorage.setItem('smokehouse.loja.idade', JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
      if (sigla) localStorage.setItem('smokehouse.loja.sigla', JSON.stringify(sigla))
      if (cookies) localStorage.setItem('smokehouse.loja.cookies', JSON.stringify(cookies))
    },
    [idade, sigla ?? null, cookies] as const,
  )
  const lojas = await simularRpc(page, 'loja_lojas', LOJAS_EXEMPLO)
  const categorias = await simularRpc(page, 'loja_categorias', categoriasExemplo())
  const catalogo = await simularRpc(page, 'loja_catalogo', (corpo) => {
    const args = (corpo ?? {}) as { p_loja?: string; p_categoria_id?: string; p_busca?: string; p_ids?: string[]; p_limite?: number }
    return filtrarCatalogo(catalogoExemplo(args.p_loja ?? 'PNZ'), args)
  })
  return { lojas, categorias, catalogo }
}
