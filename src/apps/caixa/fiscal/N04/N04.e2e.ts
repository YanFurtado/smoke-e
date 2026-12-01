// FS-08 · N04 Notas emitidas no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01). Leituras de nfce e a função fiscal-arquivo respondidas aqui.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { detalheRest, notasRest, tributosRest } from './exemplo'

const SERVIDOR = '2026-11-24T18:00:00-03:00'
const VITRINE = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent('/caixa/nfce/notas')}`
const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T08:00:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 },
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR,
}

function responder(route: Route, corpo: unknown) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origem }, body: JSON.stringify(corpo) })
}

async function abrir(page: Page) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await page.route(/\/rest\/v1\/nfce\?/, (r) => {
    const url = r.request().url()
    // detalhe (eq id, maybeSingle) x lista (eq loja_id)
    return responder(r, /[?&]id=eq\./.test(url) ? detalheRest() : notasRest())
  })
  await page.route(/\/rest\/v1\/nfce_itens_tributos\?/, (r) => responder(r, tributosRest()))
  await page.goto(VITRINE)
  await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible()
  await expect(page.getByText('Mariana Albuquerque').first()).toBeVisible({ timeout: 15_000 })
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

test.describe('N04 · Notas emitidas', () => {
  test('FS-08 · captura da N04', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    if (testInfo.project.name !== 'celular') await expect(page.getByTestId('n04-chave')).toContainText('2626 1100')
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N04', testInfo)
  })

  test('FS-08 · filtro Em contingência e busca por número', async ({ page }, testInfo) => {
    await abrir(page)
    const toque = !!testInfo.project.use.hasTouch
    const filtro = page.getByRole('radio', { name: /Em contingência/ })
    if (toque) await filtro.tap()
    else await filtro.click()
    const lista = page.getByRole('region', { name: 'Lista de notas' })
    await expect(lista.getByText('Em contingência')).toBeVisible()
    await expect(lista.getByText('Mariana Albuquerque')).toHaveCount(0)
    if (toque) await page.getByRole('radio', { name: /Todas/ }).tap()
    else await page.getByRole('radio', { name: /Todas/ }).click()
    await page.getByLabel('Buscar nota').fill('4.821')
    await expect(lista.getByText('Tabacaria do Porto Ltda')).toBeVisible()
    await expect(lista.getByText('Mariana Albuquerque')).toHaveCount(0)
  })

  test('FS-08 · celular: tocar na nota abre o detalhe com DANFE e XML', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular')
    await abrir(page)
    await page.getByRole('region', { name: 'Lista de notas' }).getByText('Mariana Albuquerque').tap()
    const folha = page.getByRole('dialog')
    await expect(folha.getByText('126260019482317')).toBeVisible()
    await expect(folha.getByRole('button', { name: /DANFE/ })).toBeEnabled()
    await expect(folha.getByRole('button', { name: /Cancelar/ })).toBeEnabled() // nota autorizada: abre a N06
    await semRolagemLateral(page)
    await capturarTela(page, 'N04-detalhe', testInfo, { paginaInteira: false })
  })

  test('FS-08 · computador: menu ⋯ com Cancelar NFC-e ligado (nota autorizada) e Esc fecha o menu', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'teclado só no computador')
    await abrir(page)
    await page.getByRole('button', { name: 'Ações da NFC-e 4.823' }).click()
    const menu = page.getByRole('menu', { name: 'Ações da nota' })
    await expect(menu.getByRole('menuitem', { name: /Cancelar NFC-e/ })).toBeEnabled()
    await capturarTela(page, 'N04-menu', testInfo, { paginaInteira: false })
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  })
})
