// D18 · Troca no navegador (Playwright), nos três tamanhos, pela vitrine do caixa: abre pelo menu ⋯ do D16 (DAV 001478).
// As RPCs são simuladas (o e2e não grava no banco).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'

const vitrine = (url = '/caixa/davs') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

// DAV 001478 com 5% de desconto: 32 → 30,40 · 18 → 17,10 · 2 × 8 → 7,60 cada.
const ITENS = [
  { venda_item_id: 'i1', produto_id: 'p1', descricao: 'Carvão de coco Zomo 1 kg', vendida: 1, ja_devolvida: 0, disponivel: 1, valor_unitario: 30.4 },
  { venda_item_id: 'i2', produto_id: 'p2', descricao: 'Essência Zomo Love 66 50 g', vendida: 1, ja_devolvida: 0, disponivel: 1, valor_unitario: 17.1 },
  { venda_item_id: 'i3', produto_id: 'p3', descricao: 'OCB King Size Slim Premium', vendida: 2, ja_devolvida: 0, disponivel: 2, valor_unitario: 7.6 },
]

const REGRAS = { troca_prazo_dias: 30, troca_exige_ticket: false, troca_pede_senha: false, troca_volta_estoque: true, sobra_troca_vira_credito: true }

async function preparar(page: Page, o: { semCliente?: boolean; regras?: Partial<typeof REGRAS> } = {}) {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'vendas_emitidas', LISTA)
  await simularRpc(page, 'venda_detalhe', (corpo) => ({
    ...detalheExemplo((corpo as { p_venda_id: string }).p_venda_id),
    subtotal: 66,
    total: 62.7,
    data_limite_troca: '2026-12-24',
    ...(o.semCliente ? { cliente: null, cliente_id: null } : {}),
  }))
  await simularRpc(page, 'itens_para_troca', ITENS)
  await page.route('**/rest/v1/configuracoes?**', (r) => r.fulfill({ json: { ...REGRAS, ...o.regras } }))
  // depois de trocar, a janela leva à venda (D04), que lê as vendas abertas do terminal
  await simularRpc(page, 'vendas_abertas', [])
  // retrato das trocas abertas da venda, tirado antes de enviar (confere se uma resposta perdida gravou ou não)
  await page.route('**/rest/v1/trocas?**', (r) => r.fulfill({ json: [] }))
  const abrir = await simularRpc(page, 'abrir_venda', 'v-aberta')
  const trocar = await simularRpc(page, 'registrar_troca', 'troca-1')
  await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  const autorizar = await simularRpc(page, 'autorizar', 'token-1')
  await page.goto(vitrine())
  await expect(page.getByRole('radio', { name: /Todos/ })).toContainText('12', { timeout: 15_000 })
  return { abrir, trocar, autorizar }
}

async function abrirJanela(page: Page, testInfo: { project: { name: string; use: { hasTouch?: boolean } } }) {
  const linha = page.getByText('Rafael Coelho').first()
  if (testInfo.project.use.hasTouch) await linha.tap()
  else await linha.click()
  const detalhe = page.getByRole('region', { name: 'Detalhe da venda' })
  await expect(detalhe.getByText('DAV 001478')).toBeVisible()
  if (testInfo.project.name === 'celular') await detalhe.getByRole('button', { name: 'Ações do DAV' }).tap()
  else await page.getByRole('button', { name: 'Ações do DAV 001478' }).click()
  await page.getByRole('menuitem', { name: 'Troca', exact: true }).click()
  const j = page.getByRole('dialog', { name: 'Troca' })
  await expect(j.getByText('Carvão de coco Zomo 1 kg')).toBeVisible()
  return j
}

async function marcar(page: Page, j: ReturnType<Page['getByRole']>, nome: string, toque: boolean) {
  const c = j.getByRole('checkbox', { name: nome })
  if (toque) await c.locator('xpath=ancestor::label').tap()
  else await c.check()
}

test.describe('D18 · Troca', () => {
  test('CX-05 · captura da D18 (itens devolvidos e crédito de troca)', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    const j = await abrirJanela(page, testInfo)
    const toque = !!testInfo.project.use.hasTouch
    await marcar(page, j, 'Carvão de coco Zomo 1 kg', toque)
    await marcar(page, j, 'Essência Zomo Love 66 50 g', toque)
    await expect(j.getByLabel('Valor do crédito')).toHaveText('47,50')
    await capturarTela(page, 'D18', testInfo, { paginaInteira: false })
  })

  test('CX-05 · escolhe os devolvidos, vê o crédito e confirma: o banco recebe só os itens e a venda aberta do terminal', async ({ page }, testInfo) => {
    const { abrir, trocar } = await preparar(page)
    const j = await abrirJanela(page, testInfo)
    const toque = !!testInfo.project.use.hasTouch
    await expect(j.getByText('1 × 32,00 · pago 30,40')).toBeVisible()
    await marcar(page, j, 'Carvão de coco Zomo 1 kg', toque)
    await marcar(page, j, 'Essência Zomo Love 66 50 g', toque)
    await expect(j.getByText('2 de 3')).toBeVisible()
    const botao = j.getByRole('button', { name: /Confirmar e voltar à venda/ })
    if (toque) await botao.tap()
    else await botao.click()
    await expect.poll(() => trocar.length).toBe(1)
    expect(abrir).toEqual([{ p_terminal_id: 'term-pnz-01', p_tipo: 'dav' }])
    expect(trocar[0]).toEqual({
      p_venda_origem_id: 'v-1478',
      p_venda_destino_id: 'v-aberta',
      p_itens: [
        { venda_item_id: 'i1', quantidade: 1 },
        { venda_item_id: 'i2', quantidade: 1 },
      ],
      p_uuid_local: expect.any(String), // o banco repete a mesma troca sem creditar de novo
    })
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('CX-05 · fora do prazo: pede a senha do supervisor e repete a troca com o token', async ({ page }, testInfo) => {
    const { trocar, autorizar } = await preparar(page)
    // a primeira tentativa o banco recusa pedindo a senha; a segunda (com token) passa
    let tentativas = 0
    await page.unroute((url) => url.pathname.endsWith('/rest/v1/rpc/registrar_troca'))
    const corpos: unknown[] = []
    await page.route(
      (url) => url.pathname.endsWith('/rest/v1/rpc/registrar_troca'),
      async (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
        corpos.push(route.request().postDataJSON())
        tentativas += 1
        const cors = { 'access-control-allow-origin': '*' }
        if (tentativas === 1) {
          return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: 'Esta função pede a senha do supervisor', details: 'venda.troca_fora_prazo', hint: 'senha_supervisor' } })
        }
        return route.fulfill({ status: 200, headers: cors, json: 'troca-1' })
      },
    )
    const j = await abrirJanela(page, testInfo)
    const toque = !!testInfo.project.use.hasTouch
    await marcar(page, j, 'Carvão de coco Zomo 1 kg', toque)
    const botao = j.getByRole('button', { name: /Confirmar e voltar à venda/ })
    if (toque) await botao.tap()
    else await botao.click()
    const s = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(s.getByText('Fora do prazo de troca')).toBeVisible()
    await expect(s.getByLabel('Quem autoriza')).toHaveValue('u-carla')
    await s.getByLabel('Senha').fill('abc123')
    await s.getByRole('button', { name: /Autorizar/ }).click()
    await expect.poll(() => corpos.length).toBe(2)
    expect(autorizar).toEqual([{ p_acao: 'venda.troca_fora_prazo', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Troca fora do prazo (DAV 001478)' }])
    expect((corpos[1] as { p_token: string }).p_token).toBe('token-1')
    expect(trocar).toHaveLength(0)
  })

  test('CX-05 · venda sem cliente avisa e oferece o F1', async ({ page }, testInfo) => {
    await preparar(page, { semCliente: true })
    const j = await abrirJanela(page, testInfo)
    await expect(j.getByText('Venda sem cliente')).toBeVisible()
    await expect(j.getByRole('button', { name: /Identificar cliente/ })).toBeVisible()
  })

  test('CX-05 · teclado: Esc fecha a janela sem trocar', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { trocar } = await preparar(page)
    await abrirJanela(page, testInfo)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(trocar).toHaveLength(0)
  })
})
