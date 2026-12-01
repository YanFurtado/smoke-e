import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from './preparar-e2e'

const CARRINHO = [{ produtoId: '00000000-0000-4000-9000-000000000001', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 }]

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.addInitScript((itens) => localStorage.setItem('smokehouse.loja.carrinho.pnz', JSON.stringify(itens)), CARRINHO)
  await page.goto('/loja/pnz/checkout')
})

test('moldura-loja · modo checkout no celular: topo "Finalizar pedido", sem barra de baixo, rodapé e WhatsApp', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  const topo = page.getByRole('banner')
  await expect(topo).toContainText('Finalizar pedido')
  await expect(topo).toContainText('PNZ')
  await expect(page.getByRole('combobox', { name: 'Buscar produtos' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toHaveCount(0)
  await expect(page.getByRole('contentinfo')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Falar no WhatsApp/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Voltar ao carrinho' }).tap()
  await expect(page).toHaveURL(/\/loja\/pnz\/carrinho$/)
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toBeVisible()
})

test('moldura-loja · E12 no celular: topo normal, sem barra de baixo, e a busca vai até o pé da tela (sem vão de 64 px)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await page.goto('/loja/pnz/pedido/PNZ-1043')
  const topo = page.getByRole('banner')
  await expect(topo.getByRole('combobox', { name: 'Buscar produtos' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toHaveCount(0)
  await expect(page.getByRole('contentinfo')).toHaveCount(0)
  await topo.getByRole('button', { name: 'Buscar' }).tap()
  const caixa = page.getByRole('region', { name: 'Sugestões de busca' })
  await expect(caixa).toBeVisible()
  const { y, height } = (await caixa.boundingBox())!
  expect(Math.round(y + height)).toBe(page.viewportSize()!.height)
  expect(await page.evaluate(() => document.querySelector<HTMLElement>('.loja')!.style.getPropertyValue('--loja-base'))).toBe('0px')
})

test('moldura-loja · checkout no tablet e no computador mantém o topo da loja', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'tablet e computador')
  await expect(page.getByRole('combobox', { name: 'Buscar produtos' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Todas categorias' })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toBeVisible()
})

test('moldura-loja · captura do modo checkout', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(page.getByRole('banner')).toBeVisible()
  await capturarTela(page, 'LOJA-moldura-checkout', testInfo, { paginaInteira: false })
})
