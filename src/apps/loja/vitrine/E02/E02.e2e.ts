import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await page.addInitScript(() => localStorage.setItem('smokehouse.loja.idade', JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' })))
  await page.goto('/loja')
})

test('E02 · as duas lojas aparecem com horário de agora', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Escolha a sua loja' })).toBeVisible()
  const lem = page.getByRole('button', { name: /Comprar na LEM/ })
  const pnz = page.getByRole('button', { name: /Comprar na PNZ/ })
  await expect(lem).toContainText('Aberto até 00h')
  await expect(pnz).toContainText('Aberto até 23h')
  await expect(pnz).toContainText('4,6 · 88 avaliações')
})

test('E02 · teclado: Tab até a LEM e Enter abre a loja', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await expect(page.getByRole('button', { name: /Comprar na LEM/ })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /Comprar na LEM/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/loja\/lem$/)
  await expect(page.getByRole('link', { name: /Comprando em Luís Eduardo Magalhães/ })).toBeVisible()
})

test('E02 · toque: escolher PNZ abre a loja e a escolha fica guardada', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  await page.getByRole('button', { name: /Comprar na PNZ/ }).tap()
  await expect(page).toHaveURL(/\/loja\/pnz$/)
  await page.goto('/loja')
  await expect(page).toHaveURL(/\/loja\/pnz$/)
})

test('E02 · trocar de loja pelo topo e voltar com Esc', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await page.getByRole('button', { name: /Comprar na PNZ/ }).click()
  await page.getByRole('link', { name: /Comprando em Petrolina/ }).click()
  await expect(page).toHaveURL(/\/loja\?trocar=1$/)
  await expect(page.getByRole('link', { name: 'Continuar comprando em Petrolina' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/loja\/pnz$/)
})

test('E02 · celular sem rolagem lateral', async ({ page }) => {
  await expect(page.getByRole('button', { name: /Comprar na PNZ/ })).toBeVisible()
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E02 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(page.getByRole('button', { name: /Comprar na PNZ/ })).toBeVisible()
  await capturarTela(page, 'E02', testInfo)
})
