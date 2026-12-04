// O03 · Financeiro dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos);
// pagar e lançar despesa também (o banco da VPS nunca recebe escrita).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/financeiro'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: 'Financeiro' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Contas a pagar' })).toContainText('R$ 13.115,00 em 8 contas')
}

test('O03 · captura do financeiro', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O03', testInfo)
})

test('O03 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O03 · resultado e demonstrativo vêm do banco', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  await expect(page.getByText('-R$ 10.359,12').first()).toBeVisible()
  await expect(page.getByRole('table', { name: 'Demonstrativo do período' })).toContainText('R$ 3.473,42')
})

test('O03 · pagar uma conta: escolhe a conta de saída e grava pela RPC', { tag: '@captura' }, async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { pagarConta } = (await prepararDonos(page)) as { pagarConta: unknown[] }
  await abrir(page)
  const lista = page.getByRole('region', { name: 'Contas a pagar' })
  if (testInfo.project.name === 'celular') await lista.getByRole('button', { name: 'Ver as 8 contas' }).tap()
  const botao = lista.getByRole('button', { name: /Pagar Reposição de sedas/ })
  if (toque) await botao.tap()
  else await botao.click()
  const j = page.getByRole('dialog', { name: 'Pagar conta' })
  const saida = j.getByRole('combobox', { name: 'Sai de qual conta' })
  await expect(j.getByRole('option', { name: 'Banco PNZ' })).toBeAttached()
  await expect(saida).toHaveValue('') // com duas contas na loja, quem paga escolhe
  await saida.selectOption('conta-pnz-banco')
  await expect(j.getByLabel('Valor a pagar (R$)')).toHaveValue('2150,00')
  await capturarTela(page, 'O03-pagar', testInfo, { paginaInteira: false })
  if (toque) await j.getByRole('button', { name: 'Pagar', exact: true }).tap()
  else await j.getByRole('button', { name: 'Pagar', exact: true }).click()
  await expect(page.getByText(/Reposição de sedas \(distribuidor\) \(Loja PNZ\): R\$\s2\.150,00 pagos/)).toBeVisible()
  expect(pagarConta).toEqual([{ p_conta_pagar_id: 'cp-3', p_conta_id: 'conta-pnz-banco', p_valor: 2150 }])
})

test('O03 · lançar despesa grava pela RPC com o vencimento de hoje (do servidor)', async ({ page }) => {
  const { salvarConta } = (await prepararDonos(page)) as { salvarConta: unknown[] }
  await abrir(page)
  const form = page.getByRole('form', { name: 'Lançar despesa' })
  await expect(form.getByLabel('Vencimento')).toHaveValue('2026-11-30')
  await form.getByLabel('Descrição').fill('Conta de energia')
  await form.getByLabel('Valor (R$)').fill('640,00')
  await form.getByRole('button', { name: 'Lançar' }).click()
  await expect(page.getByText('Conta de energia: lançada em contas a pagar')).toBeVisible()
  expect(salvarConta).toEqual([
    { p_id: null, p_loja_id: 'loja-pnz', p_dados: { descricao: 'Conta de energia', categoria: 'Energia', valor: 640, vencimento: '2026-11-30' } },
  ])
})

test('O03 · Esc fecha o pagar sem gravar (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const { pagarConta } = (await prepararDonos(page)) as { pagarConta: unknown[] }
  await abrir(page)
  await page.getByRole('region', { name: 'Contas a pagar' }).getByRole('button', { name: /Pagar Energia, loja PNZ/ }).click()
  await expect(page.getByRole('dialog', { name: 'Pagar conta' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(pagarConta).toEqual([])
})

test('O03 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(CAMINHO)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
