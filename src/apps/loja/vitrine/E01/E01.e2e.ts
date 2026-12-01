import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '../../_moldura/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  // sem 18+; depois do "Sim" a loja lê o banco (simulado)
  await prepararLoja(page, { idade: false })
  // link do colaborador: a E15 grava a atribuição e manda para /loja/pnz, onde a moldura pede a idade
  await page.goto('/loja/pnz/v/carla')
})

const pergunta = (page: import('@playwright/test').Page) => page.getByRole('heading', { name: /Você tem 18 anos ou mais\?/i })

test('E01 · sem 18+ a loja não aparece e a URL fica a da loja pedida', async ({ page }) => {
  await expect(pergunta(page)).toBeVisible()
  await expect(page.getByRole('banner')).toHaveCount(0)
  await expect(page).toHaveURL(/\/loja\/pnz$/)
})

test('E01 · teclado: N avisa, S confirma e abre a loja do link', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await expect(pergunta(page)).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByRole('alert')).toHaveText('Acesso não permitido para menores de 18 anos.')
  await page.keyboard.press('s')
  await expect(page.getByRole('link', { name: /Comprando em Petrolina/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Atendimento: Carla' })).toBeVisible()
})

test('E01 · toque: "Não" avisa e "Sim, tenho 18+" abre a loja', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  await page.getByRole('button', { name: 'Não' }).tap()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Sim, tenho 18+' }).tap()
  await expect(page.getByRole('link', { name: /Comprando em Petrolina/ })).toBeVisible()
  await page.reload()
  await expect(pergunta(page)).toHaveCount(0)
})

test('E01 · cabe na tela sem rolagem lateral', async ({ page }) => {
  await expect(pergunta(page)).toBeVisible()
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
  await expect(page.getByRole('button', { name: 'Sim, tenho 18+' })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Não' })).toBeInViewport()
})

test('E01 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(pergunta(page)).toBeVisible()
  await capturarTela(page, 'E01', testInfo, { paginaInteira: false })
})
