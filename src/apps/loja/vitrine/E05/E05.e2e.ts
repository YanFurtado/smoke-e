import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import type { Page } from '@playwright/test'
import { prepararLoja } from '../../_moldura/preparar-e2e'

// a prévia da E05: Sedas da PNZ, disponível na loja, OCB e Raw, de R$ 10 a R$ 30 (3 produtos)
const URL_PREVIA = '/loja/pnz/categoria/sedas?disponivel=1&marca=OCB&marca=Raw&preco=10-30'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.goto(URL_PREVIA)
  await expect(page.getByRole('heading', { level: 1, name: 'Sedas' })).toBeVisible()
})

const produtos = (page: Page) => page.getByRole('list', { name: 'Produtos' }).getByRole('article')

test('E05 · chips dos filtros ativos acima da grade e o X tira só aquele filtro', async ({ page }) => {
  const chips = page.getByRole('group', { name: 'Filtros ativos' })
  await expect(chips.getByRole('button')).toHaveText(['Disponível na PNZ', 'OCB', 'Raw', 'R$ 10 a R$ 30', 'Limpar filtros'])
  await expect(produtos(page)).toHaveCount(3)
  // os chips ficam acima da grade
  const caixaChips = (await chips.boundingBox())!
  const caixaGrade = (await produtos(page).first().boundingBox())!
  expect(caixaChips.y + caixaChips.height).toBeLessThanOrEqual(caixaGrade.y)
  await chips.getByRole('button', { name: 'Remover filtro OCB' }).click()
  await expect(page).toHaveURL(/marca=Raw/)
  await expect(page).not.toHaveURL(/marca=OCB/)
  await expect(produtos(page)).toHaveCount(2)
  await chips.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page).toHaveURL(/\/categoria\/sedas$/)
  await expect(produtos(page)).toHaveCount(13)
  await expect(chips).toBeHidden()
})

test('E05 · computador: o painel da esquerda e os chips andam juntos', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'só computador')
  await expect(page.getByRole('checkbox', { name: /OCB/ })).toBeChecked()
  await page.getByRole('checkbox', { name: /OCB/ }).click() // o estado vem da URL: uncheck() confere antes de a rota mudar
  await expect(page.getByRole('checkbox', { name: /OCB/ })).not.toBeChecked()
  await expect(page.getByRole('group', { name: 'Filtros ativos' }).getByRole('button', { name: 'Remover filtro OCB' })).toBeHidden()
  await expect(page.getByRole('radio', { name: /R\$ 10 a R\$ 30/ })).toBeChecked()
})

test('E05 · tablet e celular: a folha tem os filtros em chips e "Ver 3 produtos" fecha', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'computador', 'só tablet e celular')
  const botao = page.getByRole('button', { name: /^Filtrar/ })
  await expect(botao).toContainText('4')
  await botao.tap()
  const folha = page.getByRole('dialog', { name: 'Filtros' })
  await expect(folha).toBeVisible()
  await expect(folha.getByRole('button', { name: /^OCB/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(folha.getByRole('switch', { name: /Disponível na loja PNZ/ })).toHaveAttribute('aria-checked', 'true')
  await folha.getByRole('button', { name: /^Raw/ }).tap()
  await expect(folha.getByRole('button', { name: 'Ver 1 produto' })).toBeVisible()
  await folha.getByRole('button', { name: 'Ver 1 produto' }).tap()
  await expect(folha).toBeHidden()
  await expect(produtos(page)).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^Filtrar/ })).toContainText('3')
})

test('E05 · tablet: gaveta à direita (440 de largura, altura toda); celular: tela cheia', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'computador', 'só tablet e celular')
  await page.getByRole('button', { name: /^Filtrar/ }).tap()
  const folha = page.getByRole('dialog', { name: 'Filtros' })
  await expect(folha).toBeVisible()
  await page.waitForTimeout(400) // a animação de entrada
  const caixa = (await folha.boundingBox())!
  const janela = page.viewportSize()!
  expect(Math.round(caixa.y)).toBe(0)
  expect(Math.round(caixa.height)).toBe(janela.height)
  expect(Math.round(caixa.x + caixa.width)).toBe(janela.width)
  if (testInfo.project.name === 'tablet') expect(Math.round(caixa.width)).toBe(440)
  else expect(Math.round(caixa.width)).toBe(janela.width)
})

test('E05 · tablet e celular: Esc e o toque fora fecham a folha', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'computador', 'só tablet e celular')
  const botao = page.getByRole('button', { name: /^Filtrar/ })
  await botao.tap()
  const folha = page.getByRole('dialog', { name: 'Filtros' })
  await expect(folha).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(folha).toBeHidden()
  await expect(botao).toBeFocused()
  if (testInfo.project.name === 'tablet') {
    await botao.tap()
    await expect(folha).toBeVisible()
    await page.touchscreen.tap(200, 500) // no véu, à esquerda da gaveta
    await expect(folha).toBeHidden()
  }
})

test('E05 · sem rolagem lateral', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E05 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  if (testInfo.project.name !== 'computador') {
    await page.getByRole('button', { name: /^Filtrar/ }).tap()
    await expect(page.getByRole('dialog', { name: 'Filtros' })).toBeVisible()
    await page.waitForTimeout(400)
  } else {
    await expect(page.getByRole('group', { name: 'Filtros ativos' })).toBeVisible()
  }
  await capturarTela(page, 'E05', testInfo, { paginaInteira: false })
})
