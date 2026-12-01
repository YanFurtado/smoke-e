// ES-01 · H06 Estoque no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Abre pela vitrine (sessão falsa). Leituras simuladas aqui; o tempo real (WebSocket) fica mudo.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { CONTAGENS_EXEMPLO, FRENTE_EXEMPLO, FUNDO_EXEMPLO } from './exemplo'
import { PRODUTO_EXEMPLO } from '../H08/exemplo'

const VITRINE = '/src/apps/host/estoque/H06/vitrine/index.html'
const naVitrine = (rota: string) => `${VITRINE}?url=${encodeURIComponent(rota)}`

async function simularBanco(page: Page) {
  await page.routeWebSocket(/realtime/, () => {})
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'estoque_contagens', (c) => [CONTAGENS_EXEMPLO[(c as { p_local: 'frente' | 'fundo' }).p_local]])
  const listas = await simularRpc(page, 'estoque_lista', (c) => {
    const { p_local, p_filtro, p_busca } = c as { p_local: string; p_filtro: string; p_busca?: string }
    let l = p_local === 'fundo' ? FUNDO_EXEMPLO : FRENTE_EXEMPLO
    if (p_filtro === 'repor') l = l.filter((x) => x.situacao === 'repor')
    if (p_filtro === 'inativos') l = l.filter((x) => !x.ativo)
    if (p_busca) l = l.filter((x) => x.descricao.toLowerCase().includes(p_busca.toLowerCase()) || x.codigo_barras.startsWith(p_busca))
    return l
  })
  // cadastro aberto pelo Enter (H08)
  for (const t of ['categorias', 'marcas', 'fornecedores', 'tabelas_rtc', 'historico_preco']) {
    await page.route(new RegExp(`/rest/v1/${t}`), (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }))
  }
  await simularRpc(page, 'produto_detalhe', PRODUTO_EXEMPLO)
  return listas
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

test('ES-01 · captura do H06 (Frente de loja)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularBanco(page)
  await page.goto(naVitrine('/host/estoque'))
  await expect(page.getByText('Isqueiro Clipper Largo Estampado')).toBeVisible()
  await page.getByText('Isqueiro Clipper Largo Estampado').click({ trial: !!testInfo.project.use.hasTouch })
  const larguras = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(larguras.doc).toBeLessThanOrEqual(larguras.janela)
  await capturarTela(page, 'H06', testInfo)
})

test('ES-01 · trocar para Fundo de loja mostra só o saldo do fundo', async ({ page }, testInfo) => {
  const listas = await simularBanco(page)
  await page.goto(naVitrine('/host/estoque'))
  await expect(page.getByText('Seda Zomo King Size Brown')).toBeVisible()
  const aba = page.getByRole('tab', { name: /Fundo de loja/ })
  if (testInfo.project.use.hasTouch) await aba.tap()
  else await aba.click()
  await expect(page.getByTestId('h06-resumo')).toContainText('Fundo de loja · 412 produtos · 9 abaixo do mínimo')
  await expect.poll(() => listas.some((c) => (c as { p_local: string }).p_local === 'fundo')).toBe(true)
  if (testInfo.project.name === 'celular') await expect(page.getByText('000120').or(page.getByText('fundo 120 · mín. 40')).first()).toBeVisible()
  else await expect(page.getByText('120/40')).toBeVisible()
})

test('ES-01 · busca e filtro Para repor', async ({ page }, testInfo) => {
  await simularBanco(page)
  await page.goto(naVitrine('/host/estoque'))
  await expect(page.getByText('Seda Zomo King Size Brown')).toBeVisible()
  const repor = page.getByRole('radio', { name: /Para repor/ })
  if (testInfo.project.use.hasTouch) await repor.tap()
  else await repor.click()
  await expect(page.getByText('Seda Zomo King Size Brown')).toBeHidden()
  await expect(page.getByText('Seda Zomo King Size Rosa')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Buscar no estoque' }).fill('zippo')
  await expect(page.getByText('Seda Zomo King Size Rosa')).toBeHidden()
  await expect(page.getByText('Isqueiro Zippo Classic Brushed Chrome')).toBeVisible()
})

test('ES-01 · setas e Enter abrem o cadastro do produto', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await simularBanco(page)
  await page.goto(naVitrine('/host/estoque'))
  await expect(page.getByText('Seda Zomo King Size Brown')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Buscar no estoque' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
})

test('ES-01 · no celular, tocar no produto abre o cadastro', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await simularBanco(page)
  await page.goto(naVitrine('/host/estoque'))
  await page.getByText('Seda Zomo King Size Brown').tap()
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
})
