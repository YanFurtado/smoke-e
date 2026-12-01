import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '../../_moldura/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.goto('/loja/pnz/categoria/sedas')
  await expect(page.getByRole('heading', { level: 1, name: 'Sedas' })).toBeVisible()
})

const produtos = (page: import('@playwright/test').Page) => page.getByRole('list', { name: 'Produtos' }).getByRole('article')

test('E04 · Sedas da PNZ com 13 produtos e preço no Pix', async ({ page }) => {
  await expect(produtos(page)).toHaveCount(13)
  await expect(page.getByText('13 produtos na loja PNZ')).toBeVisible()
  await expect(produtos(page).filter({ hasText: 'Seda Zomo King Size Brown' })).toContainText('R$ 4,75')
})

test('E04 · computador: marca na coluna de filtros e ordem pelo teclado', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await page.getByRole('checkbox', { name: /Raw/ }).click() // o estado vem da URL: check() confere antes de a rota mudar
  await expect(page.getByRole('checkbox', { name: /Raw/ })).toBeChecked()
  await expect(produtos(page)).toHaveCount(2)
  await expect(page).toHaveURL(/marca=Raw/)
  const ordem = page.getByRole('combobox', { name: 'Ordenar por' })
  await ordem.focus()
  await ordem.selectOption('maior-preco')
  await expect(produtos(page).first()).toContainText('Seda Raw KS Slim Organic Hemp')
  await page.goBack()
  await expect(page).not.toHaveURL(/ordem=/)
})

test('E04 · toque: "Filtrar" abre a folha, a marca filtra e "Ver 2 produtos" fecha', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  await page.getByRole('button', { name: 'Filtrar' }).tap()
  const folha = page.getByRole('dialog', { name: 'Filtros' })
  await expect(folha).toBeVisible()
  await folha.getByText('OCB').tap()
  await folha.getByRole('button', { name: 'Ver 2 produtos' }).tap()
  await expect(folha).toBeHidden()
  await expect(produtos(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Filtrar 1' })).toBeVisible()
})

test('E04 · busca do topo abre o resultado com a mesma listagem', async ({ page }) => {
  const campo = page.getByRole('searchbox', { name: 'Buscar produtos' })
  await campo.fill('raw')
  await campo.press('Enter')
  await expect(page).toHaveURL(/\/loja\/pnz\/busca\?q=raw$/)
  await expect(page.getByRole('heading', { level: 1, name: /Resultado para raw/i })).toBeVisible()
  await expect(produtos(page).first()).toBeVisible()
})

test('E04 · sem rolagem lateral', async ({ page }) => {
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E04 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(produtos(page)).toHaveCount(13)
  await capturarTela(page, 'E04', testInfo)
})
