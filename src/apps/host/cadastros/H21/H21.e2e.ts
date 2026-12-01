// RT-05 · H21 Fornecedores no navegador (390, 1180, 1440), pela vitrine (fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { Locator, Page } from '@playwright/test'

const VITRINE = '/src/apps/host/cadastros/H21/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Fornecedores', level: 1 })).toBeVisible()
  await expect(page.getByText('7 fornecedores')).toBeVisible()
}

const tocar = (toque: boolean) => (l: Locator) => (toque ? l.tap() : l.click())
const estado = (page: Page) => page.evaluate(() => (window as unknown as { fonteH21: { lista: { id: string; razao_social: string; contato: string | null }[] } }).fonteH21.lista)
// Celular: o formulário abre numa folha; computador e tablet: painel ao lado.
const formulario = (page: Page, celular: boolean) => (celular ? page.getByRole('dialog') : page.getByRole('complementary'))

test('RT-05 · captura da H21 (Editar)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  if (testInfo.project.name !== 'celular') await tocar(false)(page.getByRole('grid', { name: 'Fornecedores' }).getByText('Vale Fumo Distribuidora ME'))
  await capturarTela(page, 'H21', testInfo)
})

test('RT-05 · editar o contato de um fornecedor', async ({ page }, testInfo) => {
  await abrir(page)
  const celular = testInfo.project.name === 'celular'
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByText('Vale Fumo Distribuidora ME'))
  const f = formulario(page, celular)
  await expect(f.getByLabel('Razão social')).toHaveValue('Vale Fumo Distribuidora ME')
  await f.getByLabel('Contato').fill('Joelma Souza')
  await tocar(toque)(f.getByRole('button', { name: /Salvar/ }))
  await expect(page.getByText('Fornecedor salvo')).toBeVisible()
  expect((await estado(page)).find((x) => x.id === 'f4')?.contato).toBe('Joelma Souza')
})

test('RT-05 · novo fornecedor com CNPJ errado mostra o erro; certo cria', async ({ page }, testInfo) => {
  await abrir(page)
  const celular = testInfo.project.name === 'celular'
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('button', { name: 'Novo fornecedor' }))
  const f = formulario(page, celular)
  await f.getByLabel('Razão social').fill('Alfa Tabacos Ltda')
  await f.getByLabel('CNPJ').fill('11222333000180')
  await tocar(toque)(f.getByRole('button', { name: /Salvar/ }))
  await expect(f.getByText('CNPJ inválido')).toBeVisible()
  await f.getByLabel('CNPJ').fill('11222333000181')
  await tocar(toque)(f.getByRole('button', { name: /Salvar/ }))
  await expect(page.getByText('Fornecedor criado')).toBeVisible()
  await expect(page.getByText('8 fornecedores')).toBeVisible()
})

test('RT-05 · excluir pede confirmação', async ({ page }, testInfo) => {
  await abrir(page)
  const celular = testInfo.project.name === 'celular'
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByText('Vale Fumo Distribuidora ME'))
  await tocar(toque)(formulario(page, celular).getByRole('button', { name: 'Excluir' }))
  const j = page.getByRole('dialog', { name: 'Excluir fornecedor' })
  await expect(j.getByText('Excluir Vale Fumo Distribuidora ME?')).toBeVisible()
  await tocar(toque)(j.getByRole('button', { name: /Excluir/ }))
  await expect(page.getByText('Fornecedor excluído')).toBeVisible()
  await expect(page.getByText('6 fornecedores')).toBeVisible()
})

test('RT-05 · busca', async ({ page }) => {
  await abrir(page)
  await page.getByLabel('Buscar fornecedor').fill('zomo')
  await expect(page.getByText('1 de 7 fornecedores')).toBeVisible()
})

test('RT-05 · S confirma e Esc volta na exclusão (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByText('Vale Fumo Distribuidora ME').click()
  await page.getByRole('complementary').getByRole('button', { name: 'Excluir' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('7 fornecedores')).toBeVisible()
  await page.getByRole('complementary').getByRole('button', { name: 'Excluir' }).click()
  await page.keyboard.press('s')
  await expect(page.getByText('Fornecedor excluído')).toBeVisible()
})

test('RT-05 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})
