// D24 · Dicas no navegador, nos três tamanhos. Abre pelo botão Dicas do Caixa livre (D02), na vitrine do caixa.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'

async function abrir(page: Page) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(`/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent('/caixa')}`)
  await expect(page.getByRole('heading', { level: 1, name: 'CAIXA LIVRE' })).toBeVisible()
}

const dicas = (page: Page) => page.getByRole('dialog', { name: 'Dicas' })

test.describe('D24 · Dicas', () => {
  test('VE-07 · captura da D24', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await page.getByRole('button', { name: 'Dicas' }).filter({ visible: true }).click()
    await expect(dicas(page).getByRole('region', { name: 'Teclas' })).toBeVisible()
    if (testInfo.project.name !== 'celular') {
      await expect(page.getByRole('contentinfo').getByRole('status')).toHaveText('Servidor conectado', { timeout: 15_000 })
    }
    await capturarTela(page, 'D24', testInfo, { paginaInteira: false })
  })

  test('VE-07 · sem mouse: Dicas pelo teclado mostra as teclas da especificação; Esc fecha e volta à busca', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    const busca = page.getByRole('textbox', { name: 'Buscar produto' })
    await expect(busca).toBeFocused()
    await page.keyboard.press('Tab') // ☰
    await page.keyboard.press('Tab') // Dicas
    await page.keyboard.press('Enter')
    const teclas = dicas(page).getByRole('region', { name: 'Teclas' })
    await expect(teclas.getByRole('definition')).toHaveText([
      'Identificar cliente',
      'Formas de pagamento',
      'Cancelar cupom',
      'Nova venda, guarda a atual (até 4)',
      'Trocar de venda',
      'Observação no cupom',
      'Alterar o valor de um item',
      'Menu principal',
      'Volta para a tela anterior',
    ])
    await page.keyboard.press('F3') // nada da venda dispara com a janela aberta
    await expect(dicas(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(busca).toBeFocused()
  })

  test('VE-07 · toque: abre, rola até "Nas listas" e fecha; celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await abrir(page)
    await page.getByRole('button', { name: 'Dicas' }).filter({ visible: true }).tap()
    const listas = dicas(page).getByRole('region', { name: 'Nas listas' })
    await listas.scrollIntoViewIfNeeded()
    await expect(listas).toBeVisible()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await dicas(page).getByRole('button', { name: 'Fechar' }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
