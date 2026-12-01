import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import type { Page } from '@playwright/test'
import { prepararLoja } from '../../_moldura/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.goto('/loja/pnz')
  await expect(page.getByRole('banner')).toBeVisible()
})

const sugestoes = (page: Page) => page.getByRole('region', { name: 'Sugestões de busca' })

/** Celular: o campo está na linha de baixo do topo; tocar nele abre a busca. Tablet e computador: o campo está no topo. */
async function abrirEDigitar(page: Page, texto: string, celular: boolean) {
  if (celular) {
    await page.getByRole('banner').getByRole('button', { name: 'Buscar' }).tap()
    await expect(sugestoes(page)).toBeVisible()
  }
  const campo = page.getByRole('searchbox', { name: 'Buscar produtos' })
  await campo.fill(texto)
  return campo
}

test('E06 · "seda" mostra categorias, produtos com preço e "Ver todos os 18 resultados"', async ({ page }, testInfo) => {
  const celular = testInfo.project.name === 'celular'
  await abrirEDigitar(page, 'seda', celular)
  const p = sugestoes(page)
  await expect(p.getByRole('region', { name: 'Categorias' }).getByRole('link')).toHaveCount(2)
  await expect(p.getByRole('region', { name: 'Produtos' }).getByRole('link')).toHaveCount(celular ? 5 : 6)
  await expect(p.getByRole('region', { name: 'Produtos' }).getByRole('link').first()).toContainText('R$ 5,00')
  await expect(p.getByRole('link', { name: celular ? 'Ver os 18 resultados' : /Ver todos os 18 resultados para “seda”/ })).toBeVisible()
})

test('E06 · campo vazio mostra as buscas mais procuradas e um toque leva ao resultado', async ({ page }, testInfo) => {
  const celular = testInfo.project.name === 'celular'
  if (celular) await page.getByRole('banner').getByRole('button', { name: 'Buscar' }).tap()
  else await page.getByRole('searchbox', { name: 'Buscar produtos' }).click()
  const p = sugestoes(page)
  await expect(p.getByRole('region', { name: 'Mais procurados' })).toBeVisible()
  await p.getByRole('link', { name: 'Raw', exact: true }).click()
  await expect(page).toHaveURL(/\/loja\/pnz\/busca\?q=Raw$/)
  await expect(page.getByRole('heading', { level: 1, name: /Resultado para Raw/i })).toBeVisible()
  await expect(sugestoes(page)).toBeHidden()
})

test('E06 · computador: setas, Enter na opção marcada e Esc', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const campo = await abrirEDigitar(page, 'zippo', false)
  await expect(sugestoes(page).getByRole('link', { name: /Isqueiro Zippo Clássico/ })).toBeVisible()
  await campo.press('Escape')
  await expect(sugestoes(page)).toBeHidden()
  await campo.focus()
  await campo.fill('zippo ')
  await expect(sugestoes(page)).toBeVisible()
  await campo.press('ArrowDown') // categoria "Isqueiros"
  await campo.press('ArrowDown') // Clipper
  await campo.press('ArrowDown') // Zippo
  await expect(campo).toHaveAttribute('aria-activedescendant', /loja-sugestao-2/)
  await campo.press('Enter')
  await expect(page).toHaveURL(/\/loja\/pnz\/busca\?q=Isqueiro%20Zippo%20Cl%C3%A1ssico$/)
})

test('E06 · tablet e computador: o véu atrás das sugestões fecha ao tocar fora', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'só tablet e computador')
  await abrirEDigitar(page, 'seda', false)
  await expect(sugestoes(page)).toBeVisible()
  await page.mouse.click(testInfo.project.name === 'tablet' ? 900 : 1300, 700)
  await expect(sugestoes(page)).toBeHidden()
})

test('E06 · celular: voltar fecha a busca e o topo volta ao normal', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await abrirEDigitar(page, 'seda', true)
  await page.getByRole('button', { name: 'Fechar a busca' }).tap()
  await expect(sugestoes(page)).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toBeVisible()
})

test('E06 · sem rolagem lateral com as sugestões abertas', async ({ page }, testInfo) => {
  await abrirEDigitar(page, 'seda', testInfo.project.name === 'celular')
  await expect(sugestoes(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E06 · captura', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirEDigitar(page, 'seda', testInfo.project.name === 'celular')
  await expect(sugestoes(page).getByRole('link', { name: /Ver (todos )?os 18 resultados/ })).toBeVisible()
  await capturarTela(page, 'E06', testInfo, { paginaInteira: false })
})
