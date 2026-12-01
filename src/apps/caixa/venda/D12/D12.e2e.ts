// D12 · Alterar valor do item (F10) e Observação (F9) no navegador (Playwright), nos três tamanhos, pela vitrine do
// caixa (moldura e telas de verdade, sessão falsa de Arthur na PNZ). O banco é o servidor em memória das telas de
// venda, com as regras de alterar_preco_item (limite de 5%, senha do supervisor, token de uso único). Nada vai ao
// Supabase da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso } from '../D04/servidor-falso'
import { ligarServidor, SERVIDOR, vendasDaPrevia, vitrine } from '../D04/ligar-servidor'

const janela = (page: Page) => page.getByRole('dialog', { name: 'Alterar valor do item' })
const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })

async function abrir(page: Page) {
  const srv = criarServidorFalso()
  vendasDaPrevia(srv)
  await ligarServidor(page, srv)
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(vitrine('/caixa/venda'))
  await barra(page).getByRole('tab', { name: /Venda 1/ }).click()
  await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  return srv
}

/** F10 no teclado; no toque, pelo menu ☰ (a barra de teclas não existe no celular). */
async function abrirF10(page: Page, comToque: boolean) {
  await expect(async () => {
    if (comToque) {
      await page.getByRole('button', { name: 'Menu principal' }).click()
      await page.getByRole('menuitem', { name: /Alterar valor/ }).click()
    } else {
      await page.keyboard.press('F10')
    }
    await expect(janela(page)).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await expect(janela(page).getByRole('textbox', { name: '1. Número do item' })).toBeFocused()
}

test.describe('D12 · Alterar valor do item (F10)', () => {
  test('VE-07 · captura da D12 (item 4 → R$ 16,50, passa do máximo sem senha)', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await abrirF10(page, !!testInfo.project.use.hasTouch)
    await janela(page).getByRole('textbox', { name: '1. Número do item' }).fill('4')
    await janela(page).getByRole('textbox', { name: '2. Novo preço unitário' }).fill('16,50')
    await expect(janela(page)).toContainText('Essência Zomo Love 66 50 g')
    await expect(janela(page)).toContainText('Item 004 · 2 × R$ 18,00')
    await expect(janela(page)).toContainText('1,50 · 8,3%')
    await expect(janela(page)).toContainText('100,00 → 97,00')
    await expect(janela(page)).toContainText('Desconto de 8,3% passa do máximo sem senha (5%)')
    await janela(page).getByRole('textbox', { name: '2. Novo preço unitário' }).focus()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await capturarTela(page, 'D12', testInfo)
  })

  test('VE-07 · só teclado: F10, 4 Enter, 16,50 Enter pede a senha do supervisor; errada recusa, certa grava e o total cai para R$ 97,00', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = await abrir(page)
    await abrirF10(page, false)
    await page.keyboard.type('4')
    await page.keyboard.press('Enter')
    await expect(janela(page).getByRole('textbox', { name: '2. Novo preço unitário' })).toBeFocused()
    await page.keyboard.type('16,50')
    await page.keyboard.press('Enter')
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha).toContainText('Desconto de 8,3% acima do limite de 5%')
    await expect(senha.getByLabel('Senha de Carla')).toBeFocused()
    await page.keyboard.type('9999')
    await page.keyboard.press('Enter')
    await expect(senha.getByText('Senha incorreta')).toBeVisible()
    await page.keyboard.type('1234')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem').nth(3)).toContainText('2 × 16,50')
    await expect(page.getByText('R$ 97,00').first()).toBeVisible()
    expect(srv.vendas[0].itens[3]).toMatchObject({ preco: 16.5, preco_tabela: 18, autorizado: true })
  })

  test('VE-07 · só teclado: dentro do limite grava sem senha; F9 grava a observação com Enter', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = await abrir(page)
    await abrirF10(page, false)
    await page.keyboard.type('3')
    await page.keyboard.press('Enter')
    await page.keyboard.type('13,50') // 14,00 → 13,50 = 3,6%
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem').nth(2)).toContainText('1 × 13,50')

    await page.keyboard.press('F9')
    const obs = page.getByRole('dialog', { name: 'Observação no cupom' })
    await expect(obs.getByRole('textbox')).toBeFocused()
    await page.keyboard.type('Cliente pediu embalagem de presente')
    await page.keyboard.press('Enter')
    await expect(obs).toHaveCount(0)
    await expect(page.getByText('Observação gravada no cupom')).toBeVisible()
    expect(srv.detalhe(srv.vendas[0].id).observacao).toBe('Cliente pediu embalagem de presente')
  })

  test('VE-07 · toque: pelo menu ☰ troca o valor do item (dentro do limite) e confirma, sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'roteiro de toque')
    const srv = await abrir(page)
    await abrirF10(page, true)
    await janela(page).getByRole('textbox', { name: '1. Número do item' }).fill('2')
    await janela(page).getByRole('textbox', { name: '2. Novo preço unitário' }).fill('14,50')
    await expect(janela(page)).toContainText('Papelito Marrom c/ Piteira + Bandeja')
    const largura = testInfo.project.name === 'celular' ? 390 : 1180
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    await janela(page).getByRole('button', { name: /Confirmar/ }).tap()
    await expect(janela(page)).toHaveCount(0)
    expect(srv.vendas[0].itens[1].preco).toBe(14.5)
  })
})
