// O02 · Visão geral dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos).
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/visao-geral'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: import('@playwright/test').Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: /Visão geral/ })).toBeVisible()
  await expect(page.getByText('R$ 6.426,30').first()).toBeVisible()
  await expect(page.getByRole('img', { name: /Faturamento por dia/ })).toBeVisible()
}

test('O02 · captura da visão geral', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O02', testInfo)
})

test('O02 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O02 · o gráfico separa a Loja PNZ da Loja LEM', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  await expect(page.getByRole('img', { name: /Loja PNZ.*Loja LEM/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Comparativo das lojas' })).toContainText('68% do total')
})

test('O02 · filtrar por loja e período troca os números', async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const clicar = (nome: string) => (toque ? page.getByRole('button', { name: nome, exact: true }).tap() : page.getByRole('button', { name: nome, exact: true }).click())
  await clicar('LEM')
  await expect(page).toHaveURL(/loja=lem/)
  await expect(page.getByText('R$ 2.042,15').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Comparativo das lojas' })).toHaveCount(0)
  await clicar('7 dias')
  await expect(page).toHaveURL(/periodo=semana/)
})

test('O02 · sem login vai para o O01 e volta depois de entrar', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(`${CAMINHO}?loja=pnz`)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
  await page.getByLabel('Usuário', { exact: true }).fill('donos')
  await page.getByLabel('Senha', { exact: true }).fill('123456')
  await page.getByLabel('Senha', { exact: true }).press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: /Visão geral/ })).toBeVisible()
  expect(new URL(page.url()).search).toBe('?loja=pnz')
})

test('O02 · Sair volta para a entrada dos donos', async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  if (testInfo.project.name === 'celular') {
    await page.getByRole('button', { name: /abrir o menu/ }).tap()
    await page.getByRole('button', { name: 'Sair' }).tap()
  } else {
    await page.getByRole('button', { name: 'Sair' }).click()
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/loja/donos')
})

test('O02 · no celular, "Mais" abre Agenda, Ajustes, Ver loja e Sair', { tag: '@captura' }, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'barra de baixo só no celular')
  await prepararDonos(page)
  await abrir(page)
  await page.getByRole('button', { name: 'Mais' }).tap()
  const folha = page.getByRole('dialog')
  for (const nome of ['Agenda', 'Ajustes', 'Ver loja', 'Sair']) await expect(folha.getByText(nome, { exact: true })).toBeVisible()
  await capturarTela(page, 'O02-mais', testInfo, { paginaInteira: false })
})
