// D06 · Cancelar item no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e telas de verdade,
// sessão falsa de Arthur na PNZ). O banco é o servidor em memória das telas de venda (D04/servidor-falso.ts) atrás das
// RPCs simuladas; a regra "cancelar item pede senha" é ligada aqui, no teste. Nada vai ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, ErroFalso, type ServidorFalso } from '../D04/servidor-falso'

/** Recusa do banco com a chave da permissão no detail (PostgREST: hint = código, details = detail). */
class Recusa extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly detalhe: string | null = null,
  ) {
    super(mensagem)
  }
}

const SERVIDOR = '2026-12-01T10:12:00-03:00'
const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?caixa=aberto&terminal=1&url=${encodeURIComponent(url)}`
type Corpo = Record<string, unknown>

interface Opcoes {
  /** Configurações › "cancelar item pede senha". */
  pedeSenha?: boolean
}

/** RPCs que a D04 e a D06 usam, respondidas pelo servidor em memória. Devolve as chamadas de cancelar_item (com token). */
async function ligar(page: Page, srv: ServidorFalso, { pedeSenha = false }: Opcoes = {}) {
  const cancelamentos: Corpo[] = []
  const tokens = new Set<string>()
  const tratadores: Record<string, (c: Corpo) => unknown> = {
    vendas_abertas: (c) => srv.vendasAbertas(String(c.p_terminal_id), c.p_tipo as 'dav'),
    venda_detalhe: (c) => srv.detalhe(String(c.p_venda_id)),
    abrir_venda: (c) => srv.abrirVenda(String(c.p_terminal_id), c.p_tipo as 'dav'),
    buscar_produtos: (c) => srv.buscar(String(c.p_texto)),
    terminal_info: (c) => ({
      terminal: { id: String(c.p_terminal_id), numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
      loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
      usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
      caixa: { id: 'cx-1', aberto_em: '2026-12-01T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 },
      fundo_troco_sugerido: 200,
      aviso_meia_noite: false,
      agora: SERVIDOR,
    }),
    resumo_caixa: () => ({ dinheiro_gaveta: 300 }),
    // a regra de senha vive no banco; aqui o teste liga e confere o token (uso único) como cancelar_item de verdade
    cancelar_item: (c) => {
      cancelamentos.push(c)
      if (pedeSenha) {
        const token = String(c.p_token ?? '')
        if (!tokens.has(token)) throw new Recusa('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.cancelar_item')
        tokens.delete(token)
      }
      return srv.cancelarItem(String(c.p_item_id))
    },
    autorizadores: () => [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }],
    autorizar: (c) => {
      if (c.p_senha !== '1234') throw new Recusa('senha_incorreta', 'Senha incorreta')
      const token = `tok-${tokens.size + cancelamentos.length}`
      tokens.add(token)
      return token
    },
  }
  await page.route(
    (url) => {
      const m = /\/rest\/v1\/rpc\/([^/?#]+)/.exec(url.pathname)
      return !!m && m[1] in tratadores
    },
    async (route) => {
      const req = route.request()
      const h = req.headers()
      const cors = {
        'access-control-allow-origin': h['origin'] ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'POST,OPTIONS',
        'access-control-allow-headers': h['access-control-request-headers'] ?? '*',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const nome = /\/rest\/v1\/rpc\/([^/?#]+)/.exec(new URL(req.url()).pathname)![1]
      let corpo: Corpo = {}
      try {
        corpo = (req.postDataJSON() ?? {}) as Corpo
      } catch {
        /* sem corpo */
      }
      try {
        const r = tratadores[nome](corpo)
        return route.fulfill({ status: 200, headers: cors, json: r === undefined ? null : r })
      } catch (e) {
        if (e instanceof Recusa) return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: e.message, hint: e.codigo, details: e.detalhe } })
        if (!(e instanceof ErroFalso)) throw e
        return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: e.message, hint: e.codigo, details: null } })
      }
    },
  )
  // tempo real: sem servidor (a tela relê sozinha depois de cancelar)
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, () => {})
  return cancelamentos
}

const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
const janela = (page: Page) => page.getByRole('dialog', { name: 'Cancelar o item' })
const campoBusca = (page: Page) => page.getByRole('textbox', { name: 'Buscar produto' }).first()

/** Venda da prévia do FigCraft (D06): 5 itens, o 2º é o Papelito Marrom. */
function vendaDaPrevia(srv: ServidorFalso) {
  const id = srv.abrirVenda('term-pnz-01')
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    srv.lancar(id, p, q)
  srv.definirCliente(id, { id: 'c1', nome: 'Mariana Albuquerque', documento: '123.456.789-09' })
  return id
}

test.describe('D06 · Cancelar item', () => {
  test('VE-03 · captura da D06 (-2 na busca, Sim/Não só com o item 2)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    await ligar(page, srv)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await campoBusca(page).focus()
    await page.keyboard.type('-2') // letra a letra, como o teclado (fill abriria a busca D03)
    await page.keyboard.press('Enter')
    await expect(janela(page)).toBeVisible()
    await expect(janela(page)).toContainText('Item 002')
    await expect(janela(page)).toContainText('Papelito Marrom c/ Piteira + Bandeja')
    await expect(janela(page)).toContainText('1 × R$ 15,00 = R$ 15,00')
    await expect(janela(page)).not.toContainText('Seda')
    await expect(janela(page).getByRole('button', { name: /^Sim/ })).toBeFocused()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await capturarTela(page, 'D06', testInfo)
  })

  test('VE-03 · só teclado: "-2" + Enter, S cancela sem senha e os itens são renumerados 001…004', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    const cancelamentos = await ligar(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await expect(campoBusca(page)).toBeFocused()
    await page.keyboard.type('-2')
    await page.keyboard.press('Enter')
    await expect(janela(page)).toBeVisible()
    await expect(janela(page).getByRole('button', { name: /^Sim/ })).toBeFocused()
    await page.keyboard.press('s')
    await expect(janela(page)).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem')).toHaveCount(4)
    await expect(cupom(page).getByRole('listitem').nth(1)).toContainText(/^002/)
    await expect(cupom(page).getByRole('listitem').nth(1)).toContainText('Isqueiro Clipper Largo Estampado')
    expect(cancelamentos).toHaveLength(1)
    expect(cancelamentos[0]).not.toHaveProperty('p_token')
    await expect(campoBusca(page)).toBeFocused()
    await expect(campoBusca(page)).toHaveValue('')
  })

  test('VE-03 · N volta sem cancelar e o "-2" continua na busca', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    const cancelamentos = await ligar(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await page.keyboard.type('-2')
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('button', { name: /^Sim/ })).toBeFocused()
    await page.keyboard.press('n')
    await expect(janela(page)).toHaveCount(0)
    await expect(campoBusca(page)).toHaveValue('-2')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    expect(cancelamentos).toHaveLength(0)
  })

  test('VE-03 · com a configuração ligada, pede a senha do supervisor; errada recusa, certa cancela com o token', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    const cancelamentos = await ligar(page, srv, { pedeSenha: true })
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await page.keyboard.type('-2')
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('button', { name: /^Sim/ })).toBeFocused()
    await page.keyboard.press('s')
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha).toContainText('Cancelar o item 002')
    await expect(senha.getByLabel('Senha de Carla')).toBeFocused()
    await page.keyboard.type('0000')
    await page.keyboard.press('Enter')
    await expect(senha.getByText('Senha incorreta')).toBeVisible()
    await page.keyboard.type('1234')
    await page.keyboard.press('Enter')
    await expect(senha).toHaveCount(0)
    await expect(janela(page)).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem')).toHaveCount(4)
    expect(cancelamentos).toHaveLength(2)
    expect(cancelamentos[0]).not.toHaveProperty('p_token')
    expect(cancelamentos[1]).toHaveProperty('p_token')
  })

  test('VE-03 · toque: Sim cancela o item no tablet e no celular, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'roteiro de toque')
    const srv = criarServidorFalso()
    vendaDaPrevia(srv)
    await ligar(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await campoBusca(page).focus()
    await page.keyboard.type('-2') // letra a letra, como o teclado (fill abriria a busca D03)
    await page.keyboard.press('Enter')
    await expect(janela(page)).toBeVisible()
    await janela(page).getByRole('button', { name: /^Sim/ }).tap()
    await expect(janela(page)).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem')).toHaveCount(4)
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
  })
})
