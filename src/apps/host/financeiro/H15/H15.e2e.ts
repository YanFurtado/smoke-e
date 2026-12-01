// FI-02 · H15 Dar baixa no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade, sessão falsa.
// As leituras do banco e as duas gravações (dar_baixa e, quando pedir senha, autorizar) são simuladas com os dados do
// desenho; o servidor de mentira (simularExemplo) segue a mesma ordem do SQL: multa e juros, depois o principal.
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AUTORIZADORES_EXEMPLO, RECIBOS_EXEMPLO } from '../H14/exemplo'
import {
  AGORA_EXEMPLO,
  CLIENTE_ID,
  EXTRATO_EXEMPLO,
  FORMAS_EXEMPLO,
  FORMA_DINHEIRO,
  FORMA_PIX,
  IDS_VENCIDAS,
  NUMERO_RECIBO_EXEMPLO,
  PARCELAS_DEPOIS_DA_BAIXA,
  RECIBO_ID_EXEMPLO,
  simularExemplo,
} from './exemplo'
import { caminhoBaixa } from './regras'
import { respostaParcelas } from '../H14/exemplo'

const VITRINE = '/src/apps/host/financeiro/H15/vitrine/index.html'
const FICHA = `/host/financeiro/receber/${CLIENTE_ID}`
const naVitrine = (urls: string[]) => `${VITRINE}?url=${encodeURIComponent(urls.join('|'))}`

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

/** O que o servidor mostra: antes da baixa ou depois (o teste do F5 vira a chave no meio). */
interface EstadoServidor {
  baixaGravada: boolean
}

async function abrir(page: Page, ids: string[] = IDS_VENCIDAS, servidor: EstadoServidor = { baixaGravada: false }) {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'extrato_cliente', EXTRATO_EXEMPLO)
  // loja_id: o contrato novo de parcelas_cliente (a vitrine é a loja PNZ)
  await simularRpc(page, 'parcelas_cliente', (corpo: unknown) => {
    const base = servidor.baixaGravada && (corpo as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : respostaParcelas(corpo)
    return servidor.baixaGravada && (corpo as { p_filtro?: string }).p_filtro !== 'aberto' ? [] : base.map((p) => ({ ...p, loja_id: 'loja-pnz' }))
  })
  await simularRpc(page, 'recibos_cliente', RECIBOS_EXEMPLO)
  await simularRpc(page, 'formas_pagamento_caixa', FORMAS_EXEMPLO)
  const simulacoes = await simularRpc(page, 'simular_baixa', simularExemplo)
  await simularRpc(page, 'recibo', { numero: NUMERO_RECIBO_EXEMPLO })
  // limite de desconto sem senha da loja (leitura da tabela configuracoes, GET)
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/configuracoes'),
    async (route) => {
      const req = route.request()
      const cors = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,OPTIONS' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      return route.fulfill({ status: 200, headers: cors, json: { desconto_max_sem_senha: 5 } })
    },
  )
  await page.goto(naVitrine([FICHA, caminhoBaixa(CLIENTE_ID, ids)]))
  await expect(page.getByRole('heading', { name: 'Dar baixa', level: 1 })).toBeVisible()
  await expect(page.getByTestId('total-devido')).toHaveText('R$ 318,76')
  await expect(page.getByLabel('Valor que o cliente está pagando')).toHaveValue(/R\$\s318,76/)
  return { simulacoes }
}

/** Grava a baixa simulada e devolve a lista dos corpos recebidos em dar_baixa. */
async function simularGravacao(page: Page) {
  return await simularRpc(page, 'dar_baixa', RECIBO_ID_EXEMPLO)
}

/** O desenho: valor pago R$ 300,00 dividido em PIX 200,00 e Dinheiro 100,00. */
async function pagar300EmDuasFormas(page: Page, t: TestInfo) {
  const pago = page.getByLabel('Valor que o cliente está pagando')
  await pago.fill('300,00')
  await expect(page.getByTestId('fica-em-aberto')).toHaveText('R$ 18,76')
  await page.getByLabel('Forma 1', { exact: true }).selectOption(FORMA_PIX)
  await page.getByLabel('Valor da forma 1').fill('200,00')
  await tocar(page.getByRole('button', { name: /Dividir em outra forma/ }), t)
  await expect(page.getByLabel('Valor da forma 2')).toHaveValue('100,00')
  await expect(page.getByTestId('soma-formas')).toHaveText('300,00')
}

test('FI-02 · captura da H15 com R$ 300,00 pagos em PIX e dinheiro', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await pagar300EmDuasFormas(page, testInfo)
  await expect(page.getByRole('table', { name: 'Parcelas da baixa' }).or(page.getByRole('list', { name: 'Parcelas da baixa' }))).toContainText('18,76')
  await page.evaluate(() => window.scrollTo(0, 0)) // a barra de cima fica fixa: sem rolar, ela sai no meio da captura
  await capturarTela(page, 'H15', testInfo)
})

test('FI-02 · devido R$ 318,76, pago R$ 300,00, resta R$ 18,76; celular sem rolagem lateral', async ({ page }, testInfo) => {
  const { simulacoes } = await abrir(page)
  await page.getByLabel('Valor que o cliente está pagando').fill('300,00')
  await expect(page.getByTestId('fica-em-aberto')).toHaveText('R$ 18,76')
  await expect(page.getByTestId('total-devido')).toHaveText('R$ 318,76')
  const parcelas = page.getByRole('table', { name: 'Parcelas da baixa' }).or(page.getByRole('list', { name: 'Parcelas da baixa' }))
  await expect(parcelas).toContainText('Quitada')
  if (testInfo.project.name === 'celular') await expect(parcelas).toContainText('Resta R$ 18,76')
  else await expect(parcelas).toContainText('Paga R$ 186,44 · resta R$ 18,76')
  const ultima = simulacoes[simulacoes.length - 1] as { p_titulo_ids: string[]; p_valor_pago?: number; p_desconto: number; p_dispensar: boolean }
  expect(ultima).toMatchObject({ p_titulo_ids: IDS_VENCIDAS, p_valor_pago: 300, p_desconto: 0, p_dispensar: false })
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('FI-02 · Confirmar baixa: grava hoje com as duas formas e volta para a ficha com o recibo', async ({ page }, testInfo) => {
  await abrir(page)
  const gravacoes = await simularGravacao(page)
  await pagar300EmDuasFormas(page, testInfo)
  await tocar(page.getByRole('button', { name: /Confirmar baixa/ }), testInfo)
  await expect(page.getByRole('heading', { name: 'Ficha do cliente (marcador da H14)' })).toBeVisible()
  await expect(page.getByTestId('recado')).toHaveText('Baixa feita. Recibo 0144')
  expect(gravacoes).toHaveLength(1)
  expect(gravacoes[0]).toEqual({
    p_titulo_ids: IDS_VENCIDAS,
    p_valor_pago: 300,
    p_pagamentos: [
      { forma_id: FORMA_PIX, valor: 200 },
      { forma_id: FORMA_DINHEIRO, valor: 100 },
    ],
    p_desconto: 0,
    p_dispensar_multa_juros: false,
  })
})

test('FI-02 · formas que não somam o valor pago travam o Confirmar baixa', async ({ page }) => {
  await abrir(page)
  await page.getByLabel('Valor que o cliente está pagando').fill('300,00')
  await expect(page.getByTestId('fica-em-aberto')).toHaveText('R$ 18,76')
  await page.getByLabel('Valor da forma 1').fill('250,00')
  await expect(page.getByText('Faltam R$ 50,00 para dar o valor pago')).toBeVisible()
  await expect(page.getByRole('button', { name: /Confirmar baixa/ })).toBeDisabled()
  await page.getByLabel('Valor da forma 1').fill('300,00')
  await expect(page.getByRole('button', { name: /Confirmar baixa/ })).toBeEnabled()
})

test('FI-02 · Dispensar multa e juros pede a senha do supervisor e repete a baixa com o token', async ({ page }, testInfo) => {
  await abrir(page)
  // Sem token o banco recusa com senha_supervisor (P0001, status 400); com o token grava e devolve o recibo.
  const gravacoes: { p_token?: string }[] = []
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/rpc/dar_baixa'),
    async (route) => {
      const req = route.request()
      const cors = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const corpo = req.postDataJSON() as { p_token?: string }
      gravacoes.push(corpo)
      if (!corpo.p_token)
        return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: 'Precisa da senha do supervisor', hint: 'senha_supervisor', details: 'financeiro.dispensar_juros' } })
      return route.fulfill({ status: 200, headers: cors, json: RECIBO_ID_EXEMPLO })
    },
  )
  await simularRpc(page, 'autorizadores', AUTORIZADORES_EXEMPLO)
  await simularRpc(page, 'autorizar', 'token-de-teste')

  await tocar(page.getByRole('switch', { name: /Dispensar multa e juros/ }), testInfo)
  await expect(page.getByTestId('total-devido')).toHaveText('R$ 310,00')
  await expect(page.getByLabel('Valor que o cliente está pagando')).toHaveValue(/R\$\s310,00/)
  await tocar(page.getByRole('button', { name: /Confirmar baixa/ }), testInfo)
  const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
  await expect(senha).toBeVisible()
  await senha.getByLabel(/Senha/).first().fill('1234')
  await tocar(senha.getByRole('button', { name: /Autorizar/ }), testInfo)
  await expect(page.getByTestId('recado')).toHaveText('Baixa feita. Recibo 0144')
  expect(gravacoes).toHaveLength(2)
  expect(gravacoes[gravacoes.length - 1]).toMatchObject({ p_dispensar_multa_juros: true, p_valor_pago: 310, p_token: 'token-de-teste' })
})

test('FI-02 · teclado: Enter confirma a baixa (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  const gravacoes = await simularGravacao(page)
  await expect(page.getByLabel('Valor que o cliente está pagando')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('recado')).toHaveText('Baixa feita. Recibo 0144')
  expect(gravacoes).toHaveLength(1)
})

test('FI-02 · teclado: Esc volta para a ficha sem gravar (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  const gravacoes = await simularGravacao(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Ficha do cliente (marcador da H14)' })).toBeVisible()
  expect(gravacoes).toHaveLength(0)
})

test('FI-02 · F5 com a baixa no ar: ao reabrir, a tela confere o servidor e volta para a ficha com o recado', async ({ page }, testInfo) => {
  const servidor: EstadoServidor = { baixaGravada: false }
  await abrir(page, IDS_VENCIDAS, servidor)
  const pedidos: unknown[] = []
  // O dar_baixa sai e o servidor grava, mas a resposta nunca volta (a página é recarregada no meio).
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/rpc/dar_baixa'),
    async (route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') {
        return route.fulfill({
          status: 204,
          headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' },
        })
      }
      pedidos.push(req.postDataJSON())
      servidor.baixaGravada = true
      await new Promise(() => {})
    },
  )
  await tocar(page.getByRole('button', { name: /Confirmar baixa/ }), testInfo)
  await expect.poll(() => pedidos.length).toBe(1)
  await expect(page.getByRole('button', { name: /Confirmar baixa/ })).toBeDisabled()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ficha do cliente (marcador da H14)' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('recado')).toHaveText('A baixa foi gravada')
  expect(pedidos).toHaveLength(1) // a tela não repetiu a baixa
})
