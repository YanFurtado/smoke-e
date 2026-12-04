// O08 · Ajustes dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos);
// salvar ajustes e bairros também (o banco da VPS nunca recebe escrita).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

const CAMINHO = '/loja/donos/ajustes'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, url = CAMINHO) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(page.getByRole('form', { name: 'Comissão e custos' }).getByLabel('Comissão dos colaboradores')).toHaveValue('5')
}

const cartao = (page: Page, nome: string) => page.getByRole('form', { name: nome })

test('O08 · captura dos ajustes', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await capturarTela(page, 'O08', testInfo)
})

test('O08 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O08 · os valores vêm do banco, loja por loja', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const comissao = cartao(page, 'Comissão e custos')
  await expect(comissao.getByLabel('Comissão dos colaboradores')).toHaveValue('5')
  await expect(comissao.getByLabel('Margem bruta média estimada')).toHaveValue('45')
  const vitrine = cartao(page, 'Vitrine e entrega')
  await expect(vitrine.getByLabel('Desconto no Pix')).toHaveValue('5')
  await expect(vitrine.getByRole('switch', { name: /Promoção 3 por 2/ })).toHaveAttribute('aria-checked', 'true')
  await expect(vitrine.getByLabel('Prazo de entrega')).toHaveValue('20 a 60 min')
  await expect(vitrine.getByRole('group', { name: 'Segunda a sábado' }).getByLabel('Fecha')).toHaveValue('23')
  await expect(page.getByRole('list', { name: 'Bairros atendidos' })).toContainText('Taxa R$ 5,00')
  await page.getByRole('button', { name: 'LEM' }).click()
  await expect(vitrine.getByLabel('Prazo de entrega')).toHaveValue('no mesmo dia')
  await expect(vitrine.getByRole('group', { name: 'Segunda a sábado' }).getByLabel('Fecha')).toHaveValue('24')
  await expect(page.getByText('Nenhum bairro cadastrado para esta loja.')).toBeVisible()
})

test('O08 · comissão e margem gravam pela RPC com a loja', async ({ page }) => {
  const { salvarAjustes } = (await prepararDonos(page)) as { salvarAjustes: unknown[] }
  await abrir(page)
  const c = cartao(page, 'Comissão e custos')
  await c.getByLabel('Comissão dos colaboradores').fill('6')
  await c.getByLabel('Margem bruta média estimada').fill('47,5')
  await c.getByRole('button', { name: 'Salvar ajustes' }).click()
  await expect(c.getByText('Ajustes salvos para a loja PNZ')).toBeVisible()
  expect(salvarAjustes).toEqual([{ p_loja: 'PNZ', p_dados: { comissao_pct: 6, margem_estimada_pct: 47.5 } }])
  await expect(c.getByLabel('Margem bruta média estimada')).toHaveValue('47,5') // lido de novo do banco
})

test('O08 · comissão acima de 50% ou margem de 100% não gravam', async ({ page }) => {
  const { salvarAjustes } = (await prepararDonos(page)) as { salvarAjustes: unknown[] }
  await abrir(page)
  const c = cartao(page, 'Comissão e custos')
  await c.getByLabel('Comissão dos colaboradores').fill('51')
  await c.getByRole('button', { name: 'Salvar ajustes' }).click()
  await expect(c.getByRole('alert')).toContainText('Use comissão entre 0 e 50% e margem entre 1 e 99%')
  await expect(c.getByLabel('Comissão dos colaboradores')).toHaveAttribute('aria-invalid', 'true')
  expect(salvarAjustes).toEqual([])
})

test('O08 · sem mudar nada, salvar não chama a RPC', async ({ page }) => {
  const { salvarAjustes } = (await prepararDonos(page)) as { salvarAjustes: unknown[] }
  await abrir(page)
  await cartao(page, 'Comissão e custos').getByRole('button', { name: 'Salvar ajustes' }).click()
  await expect(page.getByText('Nenhuma alteração para salvar.')).toBeVisible()
  expect(salvarAjustes).toEqual([])
})

test('O08 · vitrine e entrega: Pix, 3 por 2, prazo e horários gravam juntos, sem perder o resto', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { salvarAjustes } = (await prepararDonos(page)) as { salvarAjustes: unknown[] }
  await abrir(page)
  const v = cartao(page, 'Vitrine e entrega')
  await v.getByLabel('Desconto no Pix').fill('7,5')
  const promo = v.getByRole('switch', { name: /Promoção 3 por 2/ })
  if (toque) await promo.tap()
  else await promo.click()
  await v.getByLabel('Prazo de entrega').fill('30 a 70 min')
  await v.getByRole('group', { name: 'Segunda a sábado' }).getByLabel('Fecha').selectOption('22.5')
  await v.getByRole('group', { name: 'Domingo' }).getByLabel('Abre').selectOption('11')
  const salvar = v.getByRole('button', { name: 'Salvar ajustes' })
  if (toque) await salvar.tap()
  else await salvar.click()
  await expect(v.getByText('Vitrine e entrega salvos para a loja PNZ')).toBeVisible()
  expect(salvarAjustes).toEqual([
    { p_loja: 'PNZ', p_dados: { desconto_pix_pct: 7.5, promo_3por2: false, horarios: { semana: [8, 22.5], domingo: [11, 22] }, eta: '30 a 70 min' } },
  ])
})

test('O08 · fechar antes de abrir não grava', async ({ page }) => {
  const { salvarAjustes } = (await prepararDonos(page)) as { salvarAjustes: unknown[] }
  await abrir(page)
  const v = cartao(page, 'Vitrine e entrega')
  await v.getByRole('group', { name: 'Domingo' }).getByLabel('Fecha').selectOption('9')
  await v.getByRole('button', { name: 'Salvar ajustes' }).click()
  await expect(v.getByRole('alert')).toContainText('O horário de fechar precisa ser depois do de abrir')
  expect(salvarAjustes).toEqual([])
})

test('O08 · cadastrar bairro grava pela RPC e entra na lista', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { salvarBairro } = (await prepararDonos(page)) as { salvarBairro: unknown[] }
  await abrir(page)
  const f = cartao(page, 'Novo bairro')
  await f.getByLabel('Novo bairro').fill('Vila Nova')
  await f.getByLabel('Taxa (R$)').fill('6,5')
  const botao = f.getByRole('button', { name: 'Adicionar bairro' })
  if (toque) await botao.tap()
  else await botao.click()
  await expect(page.getByText('Bairro cadastrado: Vila Nova, R$ 6,50')).toBeVisible()
  expect(salvarBairro).toEqual([{ p_id: null, p_loja: 'PNZ', p_nome: 'Vila Nova', p_taxa: 6.5, p_ativo: true }])
  await expect(page.getByRole('list', { name: 'Bairros atendidos' })).toContainText('Vila Nova')
  await expect(f.getByLabel('Novo bairro')).toHaveValue('')
})

test('O08 · pausar um bairro tira da vitrine e dá para reativar', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { salvarBairro } = (await prepararDonos(page)) as { salvarBairro: unknown[] }
  await abrir(page)
  const chave = page.getByRole('switch', { name: /Atende o bairro Centro/ })
  if (toque) await chave.tap()
  else await chave.click()
  await expect(page.getByText('Centro pausado: a vitrine não entrega mais nesse bairro')).toBeVisible()
  expect(salvarBairro).toEqual([{ p_id: 'b-2', p_loja: 'PNZ', p_nome: 'Centro', p_taxa: 5, p_ativo: false }])
  await expect(page.getByRole('switch', { name: /Atende o bairro Centro/ })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('switch', { name: /Atende o bairro Centro/ }).click()
  await expect(page.getByText('Centro reativado')).toBeVisible()
})

test('O08 · editar nome e taxa de um bairro', async ({ page }) => {
  const { salvarBairro } = (await prepararDonos(page)) as { salvarBairro: unknown[] }
  await abrir(page)
  await page.getByRole('button', { name: 'Editar o bairro Dom Avelar' }).click()
  const f = page.getByRole('form', { name: 'Editar o bairro Dom Avelar' })
  await f.getByLabel('Taxa (R$)').fill('10')
  await f.getByRole('button', { name: 'Salvar bairro' }).click()
  await expect(page.getByText('Bairro atualizado: Dom Avelar, R$ 10,00')).toBeVisible()
  expect(salvarBairro).toEqual([{ p_id: 'b-4', p_loja: 'PNZ', p_nome: 'Dom Avelar', p_taxa: 10, p_ativo: true }])
})

test('O08 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto(CAMINHO)
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
