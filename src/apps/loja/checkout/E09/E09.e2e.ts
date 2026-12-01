import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '@testes/e2e/utilitarios/teste'
import { prepararLoja } from '@/apps/loja/_moldura/preparar-e2e'

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'papelito', nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: 'lion', nome: 'Lion Rolling Circus KS Alfafa', preco: 9, quantidade: 1 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
  { produtoId: 'piteira', nome: 'Piteira de vidro 6 mm', preco: 25, quantidade: 1 },
]
const PRECO: Record<string, number> = { zomo: 5, papelito: 7, lion: 9, macarico: 45, piteira: 25 }
const linha = (id: string, marca: string, promo: boolean) => ({ id, marca, preco: PRECO[id], promocao_3por2: promo, disponivel: 10 })
const CATALOGO = [linha('zomo', 'Zomo', true), linha('papelito', 'Papelito', true), linha('lion', 'Lion', true), linha('macarico', 'Smoking', false), linha('piteira', 'Squadafum', false)]

async function abrir(page: Page) {
  await page.goto('/loja/pnz/checkout')
  await expect(page.getByRole('heading', { level: 1, name: /Finalizar pedido/i })).toBeVisible()
}

async function preencher(page: Page, nome: string, whats: string, nasc: string) {
  await page.getByLabel('Nome completo').fill(nome)
  await page.getByRole('textbox', { name: 'WhatsApp' }).fill(whats)
  await page.getByLabel('Data de nascimento').fill(nasc)
}

test.describe('E09 · Checkout · dados', () => {
  test.beforeEach(async ({ page }) => {
    await fixarHora(page, '2026-12-01T10:00:00-03:00')
    await prepararLoja(page, { sigla: 'pnz' })
    await page.addInitScript((c) => localStorage.setItem('smokehouse.loja.carrinho.pnz', JSON.stringify(c)), CARRINHO)
    await simularRpc(page, 'loja_catalogo', CATALOGO)
  })

  test('E09 · resumo com 3 por 2 e Pix dá R$ 86,45', async ({ page }, testInfo) => {
    await abrir(page)
    if (testInfo.project.name === 'celular') {
      const faixa = page.getByRole('button', { name: /Resumo do pedido/ })
      await expect(faixa).toContainText('R$ 86,45')
      await faixa.tap()
      await expect(faixa).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByText('Promoção 3 por 2')).toBeVisible()
    } else {
      const resumo = page.getByRole('complementary', { name: 'Resumo do pedido · loja PNZ' })
      await expect(resumo.getByText('Promoção 3 por 2')).toBeVisible()
      await expect(resumo.getByText('R$ 86,45')).toBeVisible()
    }
  })

  test('E09 · erros aparecem no campo e Continuar não sai da etapa', async ({ page }) => {
    await abrir(page)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Digite nome e sobrenome.')).toBeVisible()
    await expect(page.getByText('Digite o WhatsApp com DDD.')).toBeVisible()
    await expect(page.getByLabel('Nome completo')).toBeFocused()
    await expect(page).toHaveURL(/\/loja\/pnz\/checkout$/)
  })

  test('E09 · toque: preencher e Continuar abre a entrega', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await abrir(page)
    await preencher(page, 'Mariana Albuquerque', '87988412207', '27111994')
    await expect(page.getByRole('textbox', { name: 'WhatsApp' })).toHaveValue('(87) 98841-2207')
    await page.getByRole('button', { name: 'Continuar' }).tap()
    await expect(page).toHaveURL(/\/loja\/pnz\/checkout\/entrega$/)
    const rascunho = await page.evaluate(() => JSON.parse(sessionStorage.getItem('smokehouse.loja.checkout.pnz') ?? 'null'))
    expect(rascunho.cliente).toMatchObject({ nome: 'Mariana Albuquerque', nascimentoISO: '1994-11-27' })
  })

  test('E09 · teclado: do conteúdo ao nome, Tab entre campos e Enter continua; Esc volta para a loja', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused()
    await page.keyboard.press('Enter')
    const nome = page.getByLabel('Nome completo')
    for (let i = 0; i < 6 && !(await nome.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(nome).toBeFocused()
    await page.keyboard.type('Mariana Albuquerque')
    await page.keyboard.press('Tab')
    await page.keyboard.type('87988412207')
    await page.keyboard.press('Tab')
    await page.keyboard.type('27111994')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/loja\/pnz\/checkout\/entrega$/)

    await abrir(page)
    await expect(page.getByLabel('Nome completo')).toHaveValue('Mariana Albuquerque')
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
  })

  test('E09 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    await abrir(page)
    await page.getByRole('button', { name: /Resumo do pedido/ }).tap()
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(sobra).toBeLessThanOrEqual(0)
  })

  test('E09 · captura com os dados preenchidos', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await preencher(page, 'Mariana Albuquerque', '87988412207', '27111994')
    if (testInfo.project.name !== 'celular') await expect(page.getByRole('complementary').getByText('Promoção 3 por 2')).toBeVisible()
    await page.getByLabel('Data de nascimento').focus()
    await page.evaluate(() => window.scrollTo(0, 0)) // o cabeçalho fixo não aparece no meio da página inteira
    await capturarTela(page, 'E09', testInfo)
  })
})
