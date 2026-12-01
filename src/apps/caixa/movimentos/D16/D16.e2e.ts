// D16 · DAVs emitidos no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01 da PNZ). vendas_emitidas e venda_detalhe são simulados.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, detalheExemplo, LISTA } from './exemplo'

const vitrine = (url = '/caixa/davs') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page) {
  await fixarHora(page, AGORA, { parado: true })
  const lista = await simularRpc(page, 'vendas_emitidas', LISTA)
  const detalhe = await simularRpc(page, 'venda_detalhe', (corpo) => detalheExemplo((corpo as { p_venda_id: string }).p_venda_id))
  await page.goto(vitrine())
  await expect(page.getByRole('radio', { name: /Todos/ })).toContainText('12', { timeout: 15_000 })
  return { lista, detalhe }
}

const detalhe = (page: Page) => page.getByRole('region', { name: 'Detalhe da venda' })

async function escolher1479(page: Page, toque: boolean) {
  const linha = page.getByText('Larissa Menezes').first()
  if (toque) await linha.tap()
  else await linha.click()
  await expect(detalhe(page).getByText('DAV 001479')).toBeVisible()
}

test.describe('D16 · DAVs emitidos', () => {
  test('CX-04 · captura da D16 com o menu ⋯ aberto', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    const celular = testInfo.project.name === 'celular'
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    if (celular) await detalhe(page).getByRole('button', { name: 'Ações do DAV' }).tap()
    else await page.getByRole('button', { name: 'Ações do DAV 001479' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await capturarTela(page, 'D16', testInfo, { paginaInteira: false })
  })

  test('CX-04 · filtros com contagem, período começando hoje e todas as colunas sem rolagem lateral', async ({ page }, testInfo) => {
    const { lista } = await abrir(page)
    await expect(page.getByRole('radio', { name: /Finalizados/ })).toContainText('10')
    await expect(page.getByRole('radio', { name: /Cancelados/ })).toContainText('1')
    await expect(page.getByRole('radio', { name: /Importados/ })).toContainText('1')
    await expect(page.getByRole('radio', { name: /Devolvidos/ })).toContainText('1')
    await expect(page.getByRole('button', { name: 'Período 24/11/2026 a 24/11/2026' })).toBeVisible()
    expect(lista[0]).toEqual({ p_loja_id: 'loja-pnz', p_tipo: 'dav', p_filtro: 'todos' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport?.width ?? 1440)
    if (testInfo.project.name !== 'celular') {
      const cabecalho = page.getByRole('columnheader')
      await expect(cabecalho).toHaveText(['Número', 'Hora', 'Cliente', 'Pagamento', 'Vendedor', 'Desconto', 'Total', 'Situação', ''])
      // nenhuma célula escondida por rolagem dentro da tabela
      const grade = page.getByRole('grid', { name: 'DAVs emitidos' })
      expect(await grade.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await page.getByRole('radio', { name: /Cancelados/ }).click()
    await expect(page.getByText('001484').first()).toBeVisible()
    await expect(page.getByText('001486')).toHaveCount(0)
  })

  test('CX-04 · busca por número, cliente ou produto vai ao banco', async ({ page }) => {
    const { lista } = await abrir(page)
    await page.getByRole('searchbox', { name: 'Buscar DAV' }).fill('essencia')
    await expect.poll(() => lista.some((c) => (c as { p_busca?: string }).p_busca === 'essencia')).toBe(true)
  })

  test('CX-04 · detalhe do DAV escolhido, com a devolução', async ({ page }, testInfo) => {
    await abrir(page)
    await escolher1479(page, !!testInfo.project.use.hasTouch)
    const d = detalhe(page)
    await expect(d.getByText('15:40 · Terminal 01 · Arthur')).toBeVisible()
    await expect(d.getByText('Larissa Menezes')).toBeVisible()
    await expect(d.getByText('Carvão de coco Zomo 1 kg')).toBeVisible()
    await expect(d.getByText('Devolução às 16:10')).toBeVisible()
  })

  test('CX-04 · teclado: setas escolhem, menu pela tecla, setas no menu, Esc fecha e Esc volta à venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.getByRole('grid', { name: 'DAVs emitidos' }).focus()
    await expect(detalhe(page).getByText('DAV 001486')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(detalhe(page).getByText('DAV 001485')).toBeVisible()
    await page.keyboard.press('Shift+F10')
    const menu = page.getByRole('menu', { name: 'Ações do DAV 001485' })
    await expect(menu.getByRole('menuitem', { name: 'Reimpressão do cupom' })).toBeFocused()
    await page.keyboard.press('ArrowDown') // os outros ainda estão apagados: fica na reimpressão
    await expect(menu.getByRole('menuitem', { name: 'Reimpressão do cupom' })).toBeFocused()
    await expect(menu.getByRole('menuitem', { name: 'Cancelar cupom' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })

  test('CX-04 · clique direito abre o menu da linha', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'mouse')
    await abrir(page)
    await page.getByText('Pedro Brandão').click({ button: 'right' })
    await expect(page.getByRole('menu', { name: 'Ações do DAV 001485' })).toBeVisible()
  })
})
