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
const RASCUNHO = {
  versao: 1,
  sigla: 'pnz',
  uuidLocal: '7b1e3c4a-0000-4000-8000-000000000001',
  etapas: { dados: true, entrega: false, pagamento: false },
  cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' },
  colaborador: null,
  atualizadoEm: '2026-12-01T13:00:00.000Z',
}

async function abrir(page: Page) {
  await page.goto('/loja/pnz/checkout/entrega')
  await expect(page.getByRole('heading', { level: 2, name: '2. Entrega ou retirada' })).toBeVisible({ timeout: 20_000 })
}

async function entregaEmCasa(page: Page) {
  await page.getByRole('radio', { name: /Receber em casa/ }).check()
  await expect(page.getByRole('combobox', { name: 'Bairro' })).toBeEnabled()
  await page.getByRole('combobox', { name: 'Bairro' }).selectOption('Areia Branca')
  await page.getByRole('textbox', { name: 'Rua', exact: true }).fill('Rua Dr. Pacífico da Luz')
  await page.getByRole('textbox', { name: 'Número', exact: true }).fill('214')
}

test.describe('E10 · Checkout · entrega', () => {
  test.beforeEach(async ({ page }) => {
    await fixarHora(page, '2026-12-01T15:20:00-03:00')
    await prepararLoja(page, { sigla: 'pnz' })
    await page.addInitScript(
      ([c, r]) => {
        localStorage.setItem('smokehouse.loja.carrinho.pnz', JSON.stringify(c))
        if (!sessionStorage.getItem('smokehouse.loja.checkout.pnz')) sessionStorage.setItem('smokehouse.loja.checkout.pnz', JSON.stringify(r))
      },
      [CARRINHO, RASCUNHO] as const,
    )
    await simularRpc(page, 'loja_catalogo', CATALOGO)
  })

  test('E10 · retirada é o padrão e Continuar abre o pagamento', async ({ page }) => {
    await abrir(page)
    await expect(page.getByRole('radio', { name: /Retirar na loja/ })).toBeChecked()
    await expect(page.getByRole('radio', { name: 'O quanto antes (até 20 min)' })).toBeChecked()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page).toHaveURL(/\/loja\/pnz\/checkout\/pagamento$/)
  })

  test('E10 · entrega em Areia Branca soma R$ 7,00: total no Pix R$ 93,45', async ({ page }, testInfo) => {
    await abrir(page)
    await entregaEmCasa(page)
    if (testInfo.project.name === 'celular') {
      await expect(page.getByText('Total no Pix · entrega R$ 7,00')).toBeVisible()
      await expect(page.getByRole('button', { name: /Resumo do pedido/ })).toContainText('R$ 93,45')
    } else {
      const resumo = page.getByRole('complementary')
      await expect(resumo.getByText('Entrega · Areia Branca')).toBeVisible()
      await expect(resumo.getByText('R$ 93,45')).toBeVisible()
    }
  })

  test('E10 · toque: entrega completa e Continuar grava o endereço', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await abrir(page)
    await page.getByRole('radio', { name: /Receber em casa/ }).tap()
    await entregaEmCasa(page)
    await page.getByRole('button', { name: 'Continuar' }).tap()
    await expect(page).toHaveURL(/\/checkout\/pagamento$/)
    const r = await page.evaluate(() => JSON.parse(sessionStorage.getItem('smokehouse.loja.checkout.pnz') ?? 'null'))
    expect(r.entrega).toMatchObject({ tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214', taxa: 7 })
    expect(r.etapas.entrega).toBe(true)
  })

  test('E10 · teclado: setas trocam retirada e entrega, Enter com campos vazios mostra os erros', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.getByRole('radio', { name: /Retirar na loja/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: /Receber em casa/ })).toBeChecked()
    await expect(page.getByRole('combobox', { name: 'Bairro' })).toBeEnabled()
    await page.getByRole('textbox', { name: 'Rua', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Escolha o bairro.')).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Bairro' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
  })

  test('E10 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular 390')
    await abrir(page)
    await entregaEmCasa(page)
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(sobra).toBeLessThanOrEqual(0)
  })

  test('E10 · captura com a entrega em Areia Branca', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await entregaEmCasa(page)
    await page.getByRole('textbox', { name: 'Número', exact: true }).focus()
    await page.evaluate(() => window.scrollTo(0, 0)) // o cabeçalho fixo não aparece no meio da página inteira
    await capturarTela(page, 'E10', testInfo)
  })
})
