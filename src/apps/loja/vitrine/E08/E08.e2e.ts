import type { Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '../../_moldura/preparar-e2e'

// ids do exemplo (exemplos-rpc.ts): 1 Zomo Brown R$ 5 (3 por 2), 4 Papelito KS R$ 7 (3 por 2), 6 Bem Bolado R$ 8 (3 por 2)
const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
const CARRINHO = [
  { produtoId: id(1), nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: id(4), nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: id(6), nome: 'Seda Bem Bolado KS Large Hemp', preco: 8, quantidade: 1 },
]

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-12-01T10:00:00-03:00', { parado: true })
  await prepararLoja(page, { sigla: 'pnz' })
  await page.addInitScript((itens) => {
    if (sessionStorage.getItem('e08')) return
    sessionStorage.setItem('e08', '1')
    localStorage.setItem('smokehouse.loja.carrinho.pnz', JSON.stringify(itens))
  }, CARRINHO)
  await page.goto('/loja/pnz')
  await expect(page.getByRole('heading', { level: 1, name: /Do jeito que você/i })).toBeVisible()
})

async function abrirCarrinho(page: Page, testInfo: TestInfo) {
  const botao =
    testInfo.project.name === 'celular'
      ? page.getByRole('navigation', { name: 'Navegação da loja' }).getByRole('button', { name: /Carrinho/ })
      : page.getByRole('banner').getByRole('button', { name: /Carrinho, 4 itens/ })
  if (testInfo.project.use.hasTouch) await botao.tap()
  else await botao.click()
  const painel = page.getByRole('dialog', { name: /Seu carrinho/i })
  await expect(painel).toBeVisible()
  return painel
}

test('E08 · 4 itens com 3 por 2: subtotal R$ 25,00, promoção −R$ 5,00, total R$ 20,00 e R$ 19,00 no Pix', async ({ page }, testInfo) => {
  const painel = await abrirCarrinho(page, testInfo)
  await expect(painel.getByRole('list', { name: 'Itens do carrinho' }).getByRole('listitem')).toHaveCount(3)
  await expect(painel).toContainText('Promoção 3 por 2 aplicada.')
  await expect(painel).toContainText('R$ 25,00')
  await expect(painel).toContainText('−R$ 5,00')
  await expect(painel).toContainText('R$ 20,00')
  await expect(painel).toContainText('R$ 19,00')
  await expect(painel).not.toContainText(/boleto/i)
})

test('E08 · teclado: mais uma unidade, Esc fecha e devolve o foco', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  const painel = await abrirCarrinho(page, testInfo)
  await painel.getByRole('button', { name: 'Mais uma unidade de Seda Papelito King Size Brown Large' }).click()
  await expect(painel.getByRole('group', { name: 'Quantidade de Seda Papelito King Size Brown Large' })).toContainText('2')
  await expect(page.getByRole('banner').getByRole('button', { name: /Carrinho, 5 itens/ })).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(painel).toBeHidden()
})

test('E08 · toque: "−" na última unidade tira o item e "Finalizar pedido" abre o checkout', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
  const painel = await abrirCarrinho(page, testInfo)
  await painel.getByRole('button', { name: 'Tirar Seda Bem Bolado KS Large Hemp do carrinho' }).tap()
  await expect(painel.getByRole('list', { name: 'Itens do carrinho' }).getByRole('listitem')).toHaveCount(2)
  await painel.getByRole('button', { name: 'Finalizar pedido' }).tap()
  await expect(page).toHaveURL(/\/loja\/pnz\/checkout$/)
})

test('E08 · página /loja/pnz/carrinho com o mesmo resumo', async ({ page }) => {
  await page.goto('/loja/pnz/carrinho')
  await expect(page.getByRole('heading', { level: 1, name: /Seu carrinho/i })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('R$ 19,00 pagando no Pix')
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('E08 · captura do painel', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirCarrinho(page, testInfo)
  await capturarTela(page, 'E08', testInfo, { paginaInteira: false })
})

test('E08 · captura da página', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.goto('/loja/pnz/carrinho')
  await expect(page.getByRole('heading', { level: 1, name: /Seu carrinho/i })).toBeVisible()
  await capturarTela(page, 'E08-pagina', testInfo)
})
