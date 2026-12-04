// O06 · Equipe dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos);
// pagar comissão, tarefa e colaborador também (o banco da VPS nunca recebe escrita).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/equipe'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: 'Equipe' })).toBeVisible()
  await expect(page.getByRole('article', { name: 'João' })).toContainText('R$ 2.547,40')
}

test('O06 · captura da equipe', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O06', testInfo)
})

test('O06 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O06 · os números vêm do banco e o PIN não aparece', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const joao = page.getByRole('article', { name: 'João' })
  await expect(joao).toContainText('Meta do mês · 102%')
  await expect(joao).toContainText('Comissão a pagar: R$ 29,57')
  await expect(page.getByText(/PIN/)).toHaveCount(0)
})

test('O06 · pagar comissão pergunta antes e grava pela RPC', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { pagarComissoes } = (await prepararDonos(page)) as { pagarComissoes: unknown[] }
  await abrir(page)
  const botao = page.getByRole('article', { name: 'João' }).getByRole('button', { name: /Pagar comissão de João/ })
  if (toque) await botao.tap()
  else await botao.click()
  const j = page.getByRole('dialog', { name: 'Pagar comissão' })
  await expect(j).toContainText('Pagar a comissão de João?')
  expect(pagarComissoes).toEqual([])
  const sim = j.getByRole('button', { name: /Sim, pagar/ })
  if (toque) await sim.tap()
  else await sim.click()
  await expect(page.getByText('Comissão de R$ 29,57 paga para João')).toBeVisible()
  expect(pagarComissoes).toEqual([{ p_colaborador_id: 'c-joao' }])
})

test('O06 · nova tarefa e nova meta gravam pelas RPCs', async ({ page }) => {
  const { salvarTarefa, salvarColaborador } = (await prepararDonos(page)) as { salvarTarefa: unknown[]; salvarColaborador: unknown[] }
  await abrir(page)
  const bia = page.getByRole('article', { name: 'Bia' })
  await bia.getByLabel('Nova tarefa para Bia').fill('Conferir o estoque da vitrine')
  await bia.getByRole('button', { name: 'Adicionar' }).click()
  await expect(bia.getByText('Tarefa enviada para Bia')).toBeVisible()
  expect(salvarTarefa).toEqual([{ p_id: null, p_colaborador_id: 'c-bia', p_texto: 'Conferir o estoque da vitrine' }])
  await bia.getByLabel('Meta mensal (R$)').fill('3000')
  await bia.getByRole('button', { name: 'Salvar' }).click()
  await expect(bia.getByText(/Meta de Bia atualizada para R\$\s3\.000,00/)).toBeVisible()
  expect(salvarColaborador).toEqual([{ p_id: 'c-bia', p_dados: { nome: 'Bia', loja: 'LEM', slug: 'bia', meta_mensal: 3000 } }])
})

test('O06 · novo colaborador com PIN de 4 números', { tag: '@captura' }, async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { salvarColaborador } = (await prepararDonos(page)) as { salvarColaborador: unknown[] }
  await abrir(page)
  const novo = page.getByRole('button', { name: /Novo colaborador/ })
  if (toque) await novo.tap()
  else await novo.click()
  const j = page.getByRole('dialog', { name: 'Novo colaborador' })
  await j.getByLabel('Nome').fill('Davi')
  await j.getByLabel('Loja').selectOption('PNZ')
  await j.getByLabel('PIN', { exact: true }).fill('1234')
  await capturarTela(page, 'O06-novo', testInfo, { paginaInteira: false })
  await j.getByRole('button', { name: 'Cadastrar' }).click()
  await expect(page.getByText('Davi cadastrado(a) na loja PNZ')).toBeVisible()
  expect(salvarColaborador).toEqual([{ p_id: null, p_dados: { nome: 'Davi', loja: 'PNZ', cor: '#34925e', pin: '1234' } }])
})

test('O06 · sem loja.equipe só vê', async ({ page }) => {
  await prepararDonos(page, { permissoes: ['loja.painel'] })
  await abrir(page)
  await expect(page.getByRole('button', { name: /Novo colaborador/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Adicionar' })).toHaveCount(0)
})

test('O06 · Esc fecha o novo colaborador sem gravar (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const { salvarColaborador } = (await prepararDonos(page)) as { salvarColaborador: unknown[] }
  await abrir(page)
  await page.getByRole('button', { name: /Novo colaborador/ }).click()
  await expect(page.getByRole('dialog', { name: 'Novo colaborador' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(salvarColaborador).toEqual([])
})

test('O06 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(CAMINHO)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
