/**
 * `test` e `expect` dos testes de ponta a ponta. Importe daqui, não de '@playwright/test':
 *
 *   import { test, expect, capturarTela, fixarHora, simularRpc } from '<...>/tests/e2e/utilitarios/teste'
 *
 * Acrescenta ao test do Playwright:
 * - barreira de escrita no banco ligada em toda página (ver ./banco.ts); `test.use({ banco: 'livre' })` desliga
 *   (só contra um banco de teste isolado);
 * - `escritasBarradas`: pedidos de escrita que a barreira segurou. O teste falha no fim se sobrar algum;
 *   o teste que espera a barreira confere e esvazia a lista;
 * - `doisTerminais`: [terminal 01, terminal 02], dois contextos com a largura do projeto atual.
 */
import { test as base, expect } from '@playwright/test'
import { protegerBanco } from './banco'
import { abrirTerminais, fecharTerminais, type OpcoesTerminais, type Terminal } from './terminais'

export { expect }
export { capturarTela, LARGURAS } from './capturas'
export { fixarHora, simularRpc } from './banco'
export { abrirTerminais, fecharTerminais, opcoesDoProjeto, type Terminal } from './terminais'

interface Opcoes {
  /** 'protegido' (padrão) barra escrita no Supabase; 'livre' deixa passar. */
  banco: 'protegido' | 'livre'
  /** RPCs que só leem e podem ir ao banco mesmo com a barreira (POST /rest/v1/rpc/<nome>). */
  rpcsDeLeitura: string[]
  /** Como preparar cada terminal do `doisTerminais` (sessão, terminal no localStorage…). */
  prepararTerminais: OpcoesTerminais
}

interface Fixtures {
  escritasBarradas: string[]
  doisTerminais: [Terminal, Terminal]
}

export const test = base.extend<Opcoes & Fixtures>({
  banco: ['protegido', { option: true }],
  rpcsDeLeitura: [['agora'], { option: true }],
  prepararTerminais: [{}, { option: true }],

  escritasBarradas: async ({}, use) => {
    const barradas: string[] = []
    await use(barradas)
    if (barradas.length > 0) {
      throw new Error(
        `Escrita no banco barrada durante o teste (nenhum dado pode ficar no Supabase da VPS):\n  ${barradas.join('\n  ')}\n` +
          'Simule a RPC com simularRpc(page, nome, resposta) ou, num banco de teste isolado, use test.use({ banco: "livre" }).',
      )
    }
  },

  context: async ({ context, banco, rpcsDeLeitura, escritasBarradas }, use) => {
    if (banco === 'protegido') await protegerBanco(context, escritasBarradas, rpcsDeLeitura)
    await use(context)
  },

  doisTerminais: async ({ browser, banco, rpcsDeLeitura, escritasBarradas, prepararTerminais }, use, testInfo) => {
    const terminais = await abrirTerminais(browser, testInfo, 2, {
      ...prepararTerminais,
      banco: banco === 'protegido' ? { barradas: escritasBarradas, rpcsDeLeitura } : undefined,
    })
    await use([terminais[0], terminais[1]])
    await fecharTerminais(terminais, testInfo)
  },
})
