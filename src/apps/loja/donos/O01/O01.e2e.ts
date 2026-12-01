// O01 · Entrar no painel dos donos, no navegador de verdade (390, 1180, 1440).
// O banco da VPS não recebe escrita: o Auth e as RPCs são simulados (prepararDonos).
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

test('O01 · captura da tela de entrar', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos')
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
  await expect(page.getByLabel('Usuário', { exact: true })).toBeFocused()
  await capturarTela(page, 'O01', testInfo, { paginaInteira: false })
})

test('O01 · captura do erro de senha', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos')
  await page.getByLabel('Usuário', { exact: true }).fill('donos')
  await page.getByLabel('Senha', { exact: true }).fill('errada')
  await page.getByLabel('Senha', { exact: true }).press('Enter')
  await expect(page.getByText('Usuário ou senha incorretos')).toBeVisible()
  await capturarTela(page, 'O01-erro', testInfo, { paginaInteira: false })
})

test('O01 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos')
  await expect(page.getByLabel('Usuário', { exact: true })).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O01 · senha errada: avisa e fica na tela de entrar', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos')
  await page.getByLabel('Usuário', { exact: true }).fill('donos')
  await page.getByLabel('Senha', { exact: true }).fill('errada')
  await page.getByLabel('Senha', { exact: true }).press('Enter')
  await expect(page.getByText('Usuário ou senha incorretos')).toBeVisible()
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('')
  expect(new URL(page.url()).pathname).toBe('/loja/donos')
})

test('O01 · entra com usuário e senha (Enter no computador, toque no tablet e celular) e abre a visão geral', async ({ page }, testInfo) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos')
  await page.getByLabel('Usuário', { exact: true }).fill('donos')
  await page.getByLabel('Senha', { exact: true }).fill('123456')
  if (testInfo.project.use.hasTouch) await page.getByRole('button', { name: 'Entrar', exact: true }).tap()
  else await page.getByLabel('Senha', { exact: true }).press('Enter')
  await expect(page).toHaveURL(/\/loja\/donos\/visao-geral$/)
})

test('O01 · quem não tem a permissão do painel é barrado e fica na tela de entrar', async ({ page }) => {
  await prepararDonos(page, { logado: false, permissoes: ['caixa.vender'], nome: 'Ana' })
  await page.goto('/loja/donos')
  await page.getByLabel('Usuário', { exact: true }).fill('donos')
  await page.getByLabel('Senha', { exact: true }).fill('123456')
  await page.getByLabel('Senha', { exact: true }).press('Enter')
  await expect(page.getByText('Ana não tem acesso ao painel dos donos. Entre com outro usuário.')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/loja/donos')
})
