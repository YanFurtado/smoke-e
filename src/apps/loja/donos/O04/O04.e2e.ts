// O04 · Pedidos dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/pedidos'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: 'Pedidos' })).toBeVisible()
  await expect(page.getByRole('link', { name: /PNZ-1001/ })).toBeVisible()
}

test('O04 · captura da lista de pedidos', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O04', testInfo)
})

test('O04 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O04 · mostra o selo de pedidos novos e a hora do servidor ("hoje, 09:24")', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  await expect(page.getByText('hoje, 09:24').first()).toBeVisible()
  await expect(page.getByRole('status', { name: '3 pedidos novos' }).first()).toBeVisible()
})

test('O04 · buscar por cliente e filtrar por situação', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  await page.getByRole('searchbox', { name: 'Buscar pedidos' }).fill('diego')
  await expect(page.getByRole('link', { name: /LEM-1002/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /PNZ-1001/ })).toHaveCount(0)
  await expect(page).toHaveURL(/q=diego/)
  await page.getByRole('searchbox', { name: 'Buscar pedidos' }).fill('')
  await page.getByRole('combobox', { name: 'Situação' }).selectOption('concluido')
  await expect(page.getByRole('link', { name: /PNZ-1035/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /PNZ-1001/ })).toHaveCount(0)
})

test('O04 · abrir um pedido leva ao endereço do O05 com o filtro junto', async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page, `${CAMINHO}?loja=pnz`)
  const link = page.getByRole('link', { name: /PNZ-1001/ })
  if (testInfo.project.use.hasTouch) await link.tap()
  else await link.click()
  await expect(page).toHaveURL(/\/loja\/donos\/pedidos\/p-1001\?loja=pnz$/)
})

test('O04 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(CAMINHO)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
