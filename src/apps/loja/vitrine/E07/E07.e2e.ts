import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import type { Page } from '@playwright/test'
import { prepararLoja } from '../../_moldura/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.goto('/loja/pnz')
  await expect(page.getByRole('banner')).toBeVisible()
})

/** Tablet e computador: "Todas categorias" no topo. Celular: "Categorias" da barra de baixo. */
async function abrirMenu(page: Page, celular: boolean) {
  if (celular) {
    await page.getByRole('navigation', { name: 'Navegação da loja' }).getByRole('button', { name: 'Categorias' }).tap()
    await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible()
  } else {
    await page.getByRole('button', { name: 'Todas categorias' }).click()
    await expect(page.getByRole('region', { name: 'Todas as categorias' })).toBeVisible()
  }
}

const menu = (page: Page, celular: boolean) => page.getByRole('region', { name: celular ? 'Categorias' : 'Todas as categorias' })

test('E07 · menu com as categorias da loja, ofertas e "Mais vendidos"', async ({ page }, testInfo) => {
  const celular = testInfo.project.name === 'celular'
  await abrirMenu(page, celular)
  const m = menu(page, celular)
  await expect(m.getByRole('link', { name: /Sedas/ })).toContainText('13 produtos')
  await expect(m.getByRole('link', { name: /Narguilé/ })).toContainText('2 produtos')
  await expect(m.getByRole('link', { name: /Mais vendidos/ })).toBeVisible()
  await expect(m.getByRole('region', { name: 'Ofertas da semana' }).getByRole('link', { name: 'Ver ofertas' })).toBeVisible()
})

test('E07 · uma categoria abre a E04 e fecha o menu', async ({ page }, testInfo) => {
  const celular = testInfo.project.name === 'celular'
  await abrirMenu(page, celular)
  const link = menu(page, celular).getByRole('link', { name: /Isqueiros/ })
  if (celular) await link.tap()
  else await link.click()
  await expect(page).toHaveURL(/\/loja\/pnz\/categoria\/isqueiros$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Isqueiros' })).toBeVisible()
  await expect(menu(page, celular)).toBeHidden()
})

test('E07 · computador: Esc fecha o menu e o foco volta ao botão', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const botao = page.getByRole('button', { name: 'Todas categorias' })
  await botao.focus()
  await page.keyboard.press('Enter')
  const m = menu(page, false)
  await expect(m).toBeVisible()
  await expect(m.getByRole('link', { name: /Sedas/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(m.getByRole('link', { name: /Piteiras/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(m).toBeHidden()
  await expect(botao).toBeFocused()
})

test('E07 · tablet e computador: tocar no véu fecha o menu', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'só tablet e computador')
  await abrirMenu(page, false)
  await page.mouse.click(600, 760)
  await expect(menu(page, false)).toBeHidden()
})

test('E07 · sem rolagem lateral com o menu aberto', async ({ page }, testInfo) => {
  await abrirMenu(page, testInfo.project.name === 'celular')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E07 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirMenu(page, testInfo.project.name === 'celular')
  await expect(page.getByRole('link', { name: 'Ver ofertas' })).toBeVisible()
  await capturarTela(page, 'E07', testInfo, { paginaInteira: false })
})
