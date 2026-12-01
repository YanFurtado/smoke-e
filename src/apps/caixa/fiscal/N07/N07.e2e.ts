// FS-02 · N07 Rejeição da SEFAZ no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01). A nota e a função fiscal-emitir são respondidas aqui.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { NotaRejeitada } from './dados'
import { NFCE_ID, NOTA, notaRest } from './exemplo'

const SERVIDOR = '2026-11-24T17:43:10-03:00'
const vitrine = (extra = '') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(`/caixa/nfce/rejeicao?nfce=${NFCE_ID}${extra}`)}`
const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T08:00:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 },
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR,
}

function responder(route: Route, corpo: unknown, status = 200) {
  const h = route.request().headers()
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': h['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

async function abrir(page: Page, emitir?: { status: number; corpo: unknown }, nota: NotaRejeitada = NOTA, codigoEsperado = '778 – Informado NCM inexistente', consultar?: { status: number; corpo: unknown }) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await page.route(/\/rest\/v1\/nfce\?/, (r) => responder(r, notaRest(nota)))
  await page.route(/\/functions\/v1\/fiscal-consultar/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    return responder(r, consultar?.corpo ?? {}, consultar?.status ?? 200)
  })
  const chamadas: unknown[] = []
  await page.route(/\/functions\/v1\/fiscal-emitir/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    chamadas.push(r.request().postDataJSON())
    return responder(r, emitir?.corpo ?? {}, emitir?.status ?? 200)
  })
  await page.goto(vitrine())
  await expect(page.getByTestId('n07-codigo')).toHaveText(codigoEsperado, { timeout: 15_000 })
  return chamadas
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

test.describe('N07 · Rejeição da SEFAZ', () => {
  test('FS-02 · captura da N07', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await expect(page.getByTestId('n07-item')).toContainText('NCM 9614.00.99')
    await semRolagemLateral(page)
    await capturarTela(page, 'N07', testInfo, { paginaInteira: false })
  })

  test('FS-02 · emitir de novo manda a mesma NFC-e e, autorizada, fecha', async ({ page }, testInfo) => {
    const chamadas = await abrir(page, { status: 200, corpo: { nfce_id: NFCE_ID, situacao: 'autorizada', chave: '26261100000000000000650010000048231381933372', serie: 1, numero: 4823 } })
    if (testInfo.project.use.hasTouch) await page.getByRole('button', { name: /Emitir de novo/ }).tap()
    else await page.keyboard.press('Enter')
    await expect(page.getByTestId('n07-resultado')).toHaveText(/^Autorizada: 2626/)
    expect(chamadas).toEqual([{ nfce_id: NFCE_ID }])
  })

  test('FS-02 · cadastro ainda errado mostra a lista e mantém a janela', async ({ page }, testInfo) => {
    await abrir(page, { status: 422, corpo: { erro: 'NFC-e recusada antes da SEFAZ', erros: ['item 5 (Piteira de vidro Squadafum 6 mm): NCM com 8 dígitos é obrigatório na nota'], codigo: 'cadastro' } })
    const emitir = page.getByRole('button', { name: /Emitir de novo/ })
    if (testInfo.project.use.hasTouch) await emitir.tap()
    else await emitir.click()
    await expect(page.getByText('Ainda não dá para emitir: o cadastro continua com problema')).toBeVisible()
    await expect(page.getByTestId('n07-locais')).toContainText('NCM com 8 dígitos')
  })

  test('FS-02 · Esc volta à venda', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    await abrir(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByTestId('n07-resultado')).toHaveText('Venda aguardando autorização')
  })

  test('FS-02 · abandonar pede motivo e a senha do supervisor', async ({ page }, testInfo) => {
    await abrir(page)
    await simularRpc(page, 'abandonar_nfce_rejeitada', { code: 'P0001', message: 'Pede a senha do supervisor', details: 'senha_supervisor', hint: 'senha_supervisor' }, { status: 400 })
    await simularRpc(page, 'autorizadores', [{ id: 'u-ana', nome: 'Ana', perfil: 'Supervisor de caixa' }])
    const toque = !!testInfo.project.use.hasTouch
    const clicar = (nome: RegExp | string) => (toque ? page.getByRole('button', { name: nome }).tap() : page.getByRole('button', { name: nome }).click())
    await clicar('Abandonar a venda')
    await page.getByLabel('Motivo').fill('Cliente desistiu')
    await clicar(/Abandonar e cancelar a venda/)
    await expect(page.getByRole('dialog', { name: /senha/i }).or(page.getByText(/senha do supervisor/i)).first()).toBeVisible()
    await capturarTela(page, 'N07-abandonar', testInfo, { paginaInteira: false })
  })

  test('FS-02 · revisão: NFC-e sem resposta da SEFAZ não deixa abandonar e oferece Consultar na SEFAZ', { tag: '@captura' }, async ({ page }, testInfo) => {
    const pendente = { ...NOTA, situacao: 'pendente', cstat: null, xmotivo: null }
    await abrir(page, undefined, pendente, 'Sem resposta da SEFAZ')
    await expect(page.getByRole('button', { name: 'Abandonar a venda' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeVisible()
    await semRolagemLateral(page)
    await capturarTela(page, 'N07-sem-resposta', testInfo, { paginaInteira: false })
  })

  test('FS-02 · revisão: Consultar na SEFAZ autorizada fecha a janela e avisa a venda', async ({ page }, testInfo) => {
    const pendente = { ...NOTA, situacao: 'pendente', cstat: null, xmotivo: null }
    await abrir(page, undefined, pendente, 'Sem resposta da SEFAZ', { status: 200, corpo: { nfce_id: NFCE_ID, situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000009' } })
    const consultar = page.getByRole('button', { name: 'Consultar na SEFAZ' })
    if (testInfo.project.use.hasTouch) await consultar.tap()
    else await consultar.click()
    await expect(page.getByTestId('n07-resultado')).toHaveText(/^Autorizada: 2626/)
    await expect(page.getByRole('dialog')).toBeHidden()
  })

  test('FS-02 · revisão: denegada vira mensagem de suporte, sem Emitir de novo nem Abandonar', { tag: '@captura' }, async ({ page }, testInfo) => {
    const denegada = { ...NOTA, situacao: 'denegada', cstat: '301', xmotivo: 'Uso Denegado: Irregularidade fiscal do emitente' }
    await abrir(page, undefined, denegada, '301 – Uso Denegado: Irregularidade fiscal do emitente')
    await expect(page.getByText(/irregularidade fiscal da loja/)).toBeVisible()
    await expect(page.getByRole('button', { name: /Emitir de novo/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Abandonar a venda' })).toHaveCount(0)
    await semRolagemLateral(page)
    await capturarTela(page, 'N07-denegada', testInfo, { paginaInteira: false })
  })
})
