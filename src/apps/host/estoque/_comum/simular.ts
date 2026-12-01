// Ajudas dos testes de ponta a ponta das telas do estoque (só testes). Respondem as leituras com os dados de
// exemplo e deixam o tempo real mudo. Nada vai ao banco da VPS.
import type { Page } from '@playwright/test'
import { simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { CONTAGENS_EXEMPLO, FRENTE_EXEMPLO, FUNDO_EXEMPLO } from '../H06/exemplo'

export const VITRINE_ESTOQUE = '/src/apps/host/estoque/_comum/vitrine/index.html'
export const naVitrine = (rota: string, extra = '') => `${VITRINE_ESTOQUE}?url=${encodeURIComponent(rota)}${extra}`

export function respostaJson(corpo: unknown, origem = '*') {
  return { status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origem }, body: JSON.stringify(corpo) }
}

/** Moldura (registrar_acesso), lista e contagens do estoque, e WebSocket do tempo real sem resposta. */
export async function simularEstoque(page: Page) {
  await page.routeWebSocket(/realtime/, () => {})
  await simularRpc(page, 'registrar_acesso', null)
  // Reservado em venda aberta (tabela reservas, lida pelo H07 saindo da Frente): nenhum nos exemplos.
  await page.route(/\/rest\/v1\/reservas\?/, (r) => r.fulfill(respostaJson([])))
  await simularRpc(page, 'estoque_contagens', (c) => [CONTAGENS_EXEMPLO[(c as { p_local: 'frente' | 'fundo' }).p_local]])
  return await simularRpc(page, 'estoque_lista', (c) => {
    const { p_local, p_filtro, p_busca } = c as { p_local: string; p_filtro?: string; p_busca?: string }
    let l = p_local === 'fundo' ? FUNDO_EXEMPLO : FRENTE_EXEMPLO
    if (p_filtro === 'repor') l = l.filter((x) => x.situacao === 'repor')
    if (p_filtro === 'inativos') l = l.filter((x) => !x.ativo)
    if (p_busca) l = l.filter((x) => x.descricao.toLowerCase().includes(p_busca.toLowerCase()) || x.codigo_barras.startsWith(p_busca))
    return l
  })
}

export async function semRolagemLateral(page: Page) {
  return await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
}
