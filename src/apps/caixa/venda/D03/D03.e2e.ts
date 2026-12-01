// D03 · Busca de produto no navegador (Playwright), nos três tamanhos. Pela vitrine do caixa, na rota de
// desenvolvimento /caixa/busca (uma barra no lugar da venda que abre a BuscaProduto). O buscar_produtos é
// simulado com os produtos do FigCraft e as regras do banco (dados-teste.ts): o e2e não depende da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { buscaFalsa } from './dados-teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'
const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page, termo?: string) {
  const chamadas = await simularRpc(page, 'buscar_produtos', (corpo) => buscaFalsa((corpo as { p_texto: string }).p_texto))
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(vitrine(termo ? `/caixa/busca?termo=${encodeURIComponent(termo)}` : '/caixa/busca'))
  // a rota é carregada sob demanda: só digita depois que a barra da venda está com o foco
  if (!termo) await expect(page.getByRole('main').getByRole('textbox', { name: 'Buscar produto' })).toBeFocused()
  return chamadas
}

const janela = (page: Page) => page.getByRole('dialog', { name: 'Busca de produto' })
const campo = (page: Page) => janela(page).getByRole('textbox', { name: 'Buscar produto' })

test.describe('D03 · Busca de produto', () => {
  test('VE-02 · captura da D03', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, 'zomo')
    await expect(janela(page).getByText('Seda Zomo King Size Rosa')).toBeVisible()
    await expect(campo(page)).toBeFocused()
    await page.keyboard.press('ArrowDown') // Carvão selecionado, como no FigCraft
    if (testInfo.project.name === 'celular') {
      // celular não tem detalhes ao lado
      await expect(janela(page).getByRole('option', { selected: true })).toContainText('Carvão de coco Zomo 1 kg')
    } else {
      const detalhes = janela(page).getByRole('complementary', { name: 'Detalhes do produto' })
      await expect(detalhes.getByRole('heading')).toHaveText('Carvão de coco Zomo 1 kg')
      await expect(page.getByRole('contentinfo').getByRole('status')).toHaveText('Servidor conectado', { timeout: 15_000 })
    }
    await capturarTela(page, 'D03', testInfo, { paginaInteira: false })
  })

  test('VE-02 · busca pergunta ao banco com o texto; "6264" encontra "006264"', async ({ page }) => {
    const chamadas = await abrir(page, '6264')
    await expect(janela(page).getByText('Seda Zomo King Size Brown').first()).toBeVisible()
    expect(chamadas.at(-1)).toMatchObject({ p_texto: '6264', p_limite: 50 })
  })

  test('VE-02 · sem mouse: digitar abre a busca, setas e Enter devolvem o produto; Esc fecha e volta', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    const barra = page.getByRole('main').getByRole('textbox', { name: 'Buscar produto' })
    await expect(barra).toBeFocused()
    await page.keyboard.type('z')
    await expect(campo(page)).toBeFocused()
    await page.keyboard.type('omo')
    await expect(campo(page)).toHaveValue('zomo')
    const grade = janela(page).getByRole('grid', { name: 'Produtos encontrados' })
    await expect(grade.getByRole('row', { selected: true })).toContainText('Caixa c/50 Seda Zomo KS Brown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await expect(grade.getByRole('row', { selected: true })).toContainText('Carvão de coco Zomo 1 kg')
    await page.keyboard.press('End')
    await expect(grade.getByRole('row', { selected: true })).toContainText('Seda Zomo King Size Rosa')
    await page.keyboard.press('Home')
    await page.keyboard.press('PageDown')
    await expect(grade.getByRole('row', { selected: true })).toContainText('Seda Zomo King Size Rosa')
    await page.keyboard.press('PageUp')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(janela(page)).toHaveCount(0)
    await expect(page.getByText('Escolhido: 1 × Carvão de coco Zomo 1 kg (004401) · R$ 32,00')).toBeVisible()
    await expect(barra).toBeFocused()

    // Esc fecha sem escolher e o foco volta à barra da venda; F5 não recarrega com a busca aberta
    await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
    await page.keyboard.type('seda')
    await expect(janela(page)).toBeVisible()
    await page.keyboard.press('F5')
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1)
    await page.keyboard.press('Escape')
    await expect(janela(page)).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Venda' })).toBeVisible()
    await expect(barra).toBeFocused()
    await expect(page.getByText('Escolhido: 1 × Carvão de coco Zomo 1 kg (004401) · R$ 32,00')).toBeVisible()
  })

  test('VE-02 · leitor: código de barras + Enter de uma vez devolve o produto exato', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.keyboard.type('7898920550025', { delay: 5 })
    await page.keyboard.press('Enter')
    await expect(page.getByText('Escolhido: 1 × Seda Zomo King Size Rosa (006265) · R$ 5,00')).toBeVisible()
  })

  test('VE-03 · "2*" lança 2; "0,5*" recusado com aviso', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.keyboard.type('0,5*seda')
    await expect(janela(page).getByRole('alert')).toHaveText(/Só quantidade inteira maior que zero/)
    await page.keyboard.press('Enter')
    await expect(janela(page)).toBeVisible()
    await campo(page).fill('2*seda rosa')
    await expect(janela(page).getByRole('grid').getByText('Seda Zomo King Size Rosa')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Escolhido: 2 × Seda Zomo King Size Rosa (006265) · R$ 10,00')).toBeVisible()
  })

  test('VE-02 · clique duplo lança', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'mouse')
    await abrir(page, 'zomo')
    await janela(page).getByRole('grid').getByText('Essência Zomo Love 66 50 g').dblclick()
    await expect(page.getByText('Escolhido: 1 × Essência Zomo Love 66 50 g (005514) · R$ 18,00')).toBeVisible()
  })

  test('VE-02 · toque: tablet escolhe na lista e Lançar; celular toca no cartão; sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await abrir(page, 'zomo')
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(janela(page).getByRole('complementary')).toHaveCount(0)
      await janela(page).getByRole('option', { name: /Seda Zomo King Size Rosa/ }).tap()
    } else {
      await janela(page).getByRole('grid').getByText('Seda Zomo King Size Rosa').tap()
      await expect(janela(page).getByRole('complementary').getByRole('heading')).toHaveText('Seda Zomo King Size Rosa')
      await janela(page).getByRole('button', { name: /Lançar na venda/ }).tap()
    }
    await expect(page.getByText('Escolhido: 1 × Seda Zomo King Size Rosa (006265) · R$ 5,00')).toBeVisible()
  })
})
