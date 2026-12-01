// D05 · Produto sem estoque na frente no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e
// telas de verdade, sessão falsa de Arthur na PNZ). O banco é o servidor em memória das telas de venda, com a mesma
// recusa e a mesma mensagem de lancar_item. Nada vai ao Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, PRODUTOS_TESTE } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendasDaPrevia, vitrine } from '../D04/ligar-servidor'

const MINT = { id: 'p-5510', codigo: 5510, descricao: 'Essência Zomo Strong Mint 50 g', codigo_barras: '7898950235510', preco: 18, frente: 0, fundo: 14, minimo: 6 }

const janela = (page: Page) => page.getByRole('dialog', { name: 'Produto sem estoque' })
const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })

/** Prévia do FigCraft: Venda 1 · Mariana (7 itens) aberta, com a Mint zerada na frente e 14 no fundo. */
async function abrir(page: Page) {
  const srv = criarServidorFalso([...PRODUTOS_TESTE, MINT])
  vendasDaPrevia(srv)
  await ligarServidor(page, srv)
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(vitrine('/caixa/venda'))
  await barra(page).getByRole('tab', { name: /Venda 1/ }).click()
  await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  return srv
}

/** 5510 + Enter na barra: a busca (D03) abre com o texto e o Enter lança o produto exato. */
async function lerMint(page: Page) {
  await page.getByRole('textbox', { name: 'Buscar produto' }).first().focus()
  await page.keyboard.type('5510')
  await page.keyboard.press('Enter')
}

test.describe('D05 · Produto sem estoque na frente', () => {
  test('VE-02 · captura da D05', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await lerMint(page)
    await expect(janela(page)).toBeVisible()
    await expect(janela(page)).toContainText('Sem estoque na frente de loja')
    await expect(janela(page)).toContainText('Há 14 no fundo de loja: peça a reposição')
    await expect(janela(page)).toContainText('Estoque baixo na frente de loja')
    await expect(janela(page).getByRole('button', { name: /Voltar à busca/ })).toBeFocused()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await capturarTela(page, 'D05', testInfo)
  })

  test('VE-02 · só teclado: o produto não entra; Esc volta à busca com o cadastro selecionado; Esc de novo volta à venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await lerMint(page)
    await expect(janela(page)).toBeVisible()
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
    await expect(janela(page).getByRole('button', { name: /Voltar à busca/ })).toBeFocused()
    await page.keyboard.press('Escape')
    const busca = page.getByRole('dialog', { name: 'Busca de produto' })
    await expect(busca).toBeVisible()
    const campo = busca.getByRole('textbox', { name: 'Buscar produto' })
    await expect(campo).toHaveValue('005510')
    await expect(campo).toBeFocused()
    expect(await campo.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 6])
    // a próxima leitura substitui o texto: um produto com estoque entra
    await page.keyboard.type('7702')
    await page.keyboard.press('Enter')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(6)
  })

  test('VE-02 · toque: "Voltar à busca" fecha o aviso, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'roteiro de toque')
    await abrir(page)
    await lerMint(page)
    await expect(janela(page)).toBeVisible()
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    await janela(page).getByRole('button', { name: /Voltar à busca/ }).tap()
    await expect(janela(page)).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Busca de produto' })).toBeVisible()
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  })
})
