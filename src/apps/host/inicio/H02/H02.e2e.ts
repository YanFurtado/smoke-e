// RT-01 · H02 Início no navegador (390, 1180, 1440), pela vitrine (moldura real, fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const VITRINE = '/src/apps/host/inicio/H02/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-24T17:42:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: import('@playwright/test').Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Início', level: 1 })).toBeVisible()
  await expect(page.getByText('R$ 3.482,50').first()).toBeVisible()
}

test('RT-01 · captura da H02', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await expect(page.getByText('Essência Zomo Strong Mint 50 g')).toBeVisible()
  await capturarTela(page, 'H02', testInfo)
})

test('RT-01 · captura das Etiquetas de preço', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const botao = page.getByRole('button', { name: 'Etiquetas' })
  if (toque) await botao.tap()
  else await botao.click()
  const j = page.getByRole('dialog', { name: 'Etiquetas de preço' })
  await j.getByLabel('Produto', { exact: true }).fill('seda')
  await j.getByRole('button', { name: /Seda Zomo King Size Rosa/ }).click()
  await j.getByLabel('Produto', { exact: true }).fill('zippo')
  await j.getByRole('button', { name: /Isqueiro Zippo/ }).click()
  await expect(j.getByRole('button', { name: 'Imprimir 2 etiquetas' })).toBeEnabled()
  await capturarTela(page, 'H02-etiquetas', testInfo, { paginaInteira: false })
})

test('RT-01 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-01 · NFC-e mostra "Aguarda integração fiscal"', async ({ page }) => {
  await abrir(page)
  await expect(page.getByText('Aguarda integração fiscal')).toBeVisible()
})

test('RT-01 · sem estoque.ver: some Etiquetas e Para repor', async ({ page }) => {
  await abrir(page, '?semEstoque=1')
  await expect(page.getByRole('button', { name: 'Etiquetas' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /Para repor na frente/ })).toHaveCount(0)
})

test('RT-01 · Esc fecha as Etiquetas (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('button', { name: 'Etiquetas' }).click()
  await expect(page.getByRole('dialog', { name: 'Etiquetas de preço' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-01 · tempo real: nova venda atualiza o cartão Hoje', async ({ page }) => {
  await abrir(page)
  await page.evaluate(() => {
    const f = (window as unknown as { fonteH02: { dados: { vendido: number; vendas: number }; mudar: () => void } }).fonteH02
    f.dados.vendido = 3500
    f.dados.vendas = 48
    f.mudar()
  })
  await expect(page.getByText('R$ 3.500,00').first()).toBeVisible()
})
