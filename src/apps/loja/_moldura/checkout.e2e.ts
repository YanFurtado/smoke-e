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
  await expect(page.getByRole('searchbox', { name: 'Buscar produtos' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toHaveCount(0)
  await expect(page.getByRole('contentinfo')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Falar no WhatsApp/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Voltar para a loja' }).tap()
  await expect(page).toHaveURL(/\/loja\/pnz$/)
  await expect(page.getByRole('navigation', { name: 'Navegação da loja' })).toBeVisible()
})

test('moldura-loja · checkout no tablet e no computador mantém o topo da loja', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'tablet e computador')
  await expect(page.getByRole('searchbox', { name: 'Buscar produtos' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Todas categorias' })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toBeVisible()
})

test('moldura-loja · captura do modo checkout', { tag: '@captura' }, async ({ page }, testInfo) => {
  await expect(page.getByRole('banner')).toBeVisible()
  await capturarTela(page, 'LOJA-moldura-checkout', testInfo, { paginaInteira: false })
})
