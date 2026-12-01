// D15 · Histórico completo do cliente no navegador, nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa). ficha_cliente e historico_cliente são simuladas com os dados de ./dados-teste; nada é gravado.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { fichaDe, historicoDe, SERVIDOR_EXEMPLO } from './dados-teste'

const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page, consulta = '') {
  await fixarHora(page, SERVIDOR_EXEMPLO, { parado: true })
  const fichas = await simularRpc(page, 'ficha_cliente', (corpo) => fichaDe((corpo as { p_cliente_id: string }).p_cliente_id))
  const historicos = await simularRpc(page, 'historico_cliente', (corpo) => historicoDe(corpo))
  await page.goto(vitrine(`/caixa/dev/historico-cliente${consulta}`))
  const janela = page.getByRole('dialog', { name: /Histórico de/ })
  await expect(janela).toBeVisible()
  await expect(janela.getByText('Novembro de 2026')).toBeVisible()
  return { janela, fichas, historicos }
}

test.describe('D15 · Histórico completo do cliente', () => {
  test('CL-02 · captura da D15', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { janela } = await abrir(page)
    await expect(janela.getByRole('region', { name: 'Cadastro' })).toContainText('123.456.789-09')
    await capturarTela(page, 'D15', testInfo, { paginaInteira: false })
  })

  test('CL-02 · topo, filtros 30/90/12 meses/Tudo e a primeira compra aberta com os itens', async ({ page }) => {
    const { janela, historicos } = await abrir(page)
    expect(historicos[0]).toEqual({ p_cliente_id: 'c-mariana', p_periodo: '12m' })
    const topo = janela.getByLabel('Resumo')
    await expect(topo).toContainText('Total gasto')
    await expect(topo).toContainText('R$ 699,30')
    await expect(topo).toContainText('13 dias')
    await expect(topo).toContainText('21/11/2026')
    await expect(janela.getByRole('radio', { name: '12 meses' })).toHaveAttribute('aria-checked', 'true')
    const itens = janela.getByRole('region', { name: 'Itens da compra 001431' })
    await expect(itens).toContainText('Seda Zomo King Size Brown')
    await expect(itens).toContainText('Operador Arthur')
  })

  test('CL-02 · lateral com cadastro completo, 10 mais comprados, gasto por mês e Como paga', async ({ page }) => {
    const { janela } = await abrir(page)
    const cadastro = janela.getByRole('region', { name: 'Cadastro' })
    await expect(cadastro).toContainText('27/11/1997 · 28 anos')
    await expect(cadastro).toContainText('Petrolina–PE')
    await expect(cadastro).toContainText('12/03/2024')
    await expect(cadastro).toContainText('R$ 12,00')
    await expect(janela.getByRole('region', { name: '10 mais comprados' }).getByRole('listitem')).toHaveCount(10)
    await expect(janela.getByRole('img', { name: /Gasto por mês nos últimos 12 meses/ })).toBeVisible()
    await expect(janela.getByRole('region', { name: 'Como paga' })).toContainText('48%')
  })

  test('CL-02 · 30 dias e busca vão ao banco', async ({ page }, testInfo) => {
    const { janela, historicos } = await abrir(page)
    const toque = testInfo.project.use.hasTouch
    const filtro = janela.getByRole('radio', { name: '30 dias' })
    await (toque ? filtro.tap() : filtro.click())
    await expect(janela.getByRole('button', { name: 'Compra 000952' })).toHaveCount(0)
    expect(historicos.some((h) => (h as { p_periodo: string }).p_periodo === '30d')).toBe(true)
    await janela.getByRole('searchbox', { name: 'Buscar por produto ou número do DAV' }).fill('1302')
    await expect(janela.getByRole('button', { name: /^Compra / })).toHaveCount(1)
    expect(historicos.some((h) => (h as { p_busca?: string }).p_busca === '1302')).toBe(true)
  })

  test('CL-02 · clicar ou tocar numa compra abre os itens', async ({ page }, testInfo) => {
    const { janela } = await abrir(page)
    const linha = janela.getByRole('button', { name: 'Compra 001302' })
    await (testInfo.project.use.hasTouch ? linha.tap() : linha.click())
    await expect(janela.getByRole('region', { name: 'Itens da compra 001302' })).toBeVisible()
    await expect(janela.getByRole('region', { name: 'Itens da compra 001431' })).toHaveCount(0)
  })

  test('CL-02 · Esc fecha e volta (computador)', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { janela } = await abrir(page)
    await janela.getByRole('button', { name: 'Compra 001431' }).focus()
    await page.keyboard.press('ArrowDown')
    await expect(janela.getByRole('button', { name: 'Compra 001302' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('estado')).toHaveText('Histórico fechado')
  })

  test('CL-02 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só celular')
    const { janela } = await abrir(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const caixa = await janela.boundingBox()
    expect(caixa!.width).toBeLessThanOrEqual(390)
    const sobra = await janela.evaluate((el) => {
      const corpo = el.querySelector<HTMLElement>('.overflow-y-auto') ?? el
      return corpo.scrollWidth - corpo.clientWidth
    })
    expect(sobra).toBeLessThanOrEqual(0)
  })
})
