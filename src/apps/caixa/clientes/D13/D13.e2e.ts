// D13 · Identificar cliente (F1) no navegador, nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa). buscar_clientes e ficha_cliente são simuladas com os dados de ./dados-teste.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { buscaFalsa, CPF_MARIANA, fichaDe } from './dados-teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'
const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page, consulta = '') {
  await fixarHora(page, SERVIDOR, { parado: true })
  const buscas = await simularRpc(page, 'buscar_clientes', (corpo) => buscaFalsa((corpo as { p_texto: string }).p_texto))
  await simularRpc(page, 'ficha_cliente', (corpo) => fichaDe((corpo as { p_cliente_id: string }).p_cliente_id))
  await page.goto(vitrine(`/caixa/dev/identificar-cliente${consulta}`))
  const janela = page.getByRole('dialog', { name: 'Identificar cliente' })
  await expect(janela).toBeVisible()
  return { janela, buscas }
}

test.describe('D13 · Identificar cliente (F1)', () => {
  test('CL-01 · captura da D13', { tag: '@captura' }, async ({ page }, testInfo) => {
    const projeto = testInfo.project.name
    const { janela } = await abrir(page, projeto === 'computador' ? '?atual=1' : '')
    const busca = janela.getByRole('searchbox', { name: 'Buscar cliente' })
    await expect(janela.getByText('Últimos atendidos')).toBeVisible()
    if (projeto === 'computador') {
      await busca.fill('mari')
      await expect(janela.getByRole('option')).toHaveCount(4)
      await expect(janela.getByRole('region', { name: 'Ficha de Mariana Albuquerque' })).toBeVisible()
    } else if (projeto === 'tablet') {
      await busca.fill('123.456.789-09')
      await expect(janela.getByText('documento confere')).toBeVisible()
      await expect(janela.getByRole('region', { name: 'Ficha de Mariana Albuquerque' })).toBeVisible()
    } else {
      await busca.fill('87 9910')
      await expect(janela.getByRole('option')).toHaveCount(2)
      await expect(janela.getByRole('region', { name: 'Ficha de Rafael Coelho Nunes' })).toBeVisible()
    }
    await busca.blur()
    await capturarTela(page, 'D13', testInfo, { paginaInteira: false })
  })

  test('CL-01 · etiqueta do tipo digitado e "documento confere" sem mostrar o CPF', async ({ page }) => {
    const { janela, buscas } = await abrir(page)
    const busca = janela.getByRole('searchbox', { name: 'Buscar cliente' })
    await expect(janela.getByText('Últimos atendidos')).toBeVisible()
    expect(buscas[0]).toEqual({ p_texto: '', p_limite: 20 })
    for (const [texto, rotulo] of [
      ['mari', 'Nome'],
      ['87 9910', 'Telefone'],
      ['12.345.678/0001-95', 'CNPJ'],
      ['123.456.789-09', 'CPF'],
    ]) {
      await busca.fill(texto)
      await expect(janela.getByTestId('tipo-busca')).toHaveText(rotulo)
    }
    await expect(janela.getByRole('option')).toHaveCount(1)
    await expect(janela.getByRole('option')).toContainText('documento confere')
    await expect(janela.getByRole('region', { name: 'Ficha de Mariana Albuquerque' })).toBeVisible()
    const visivel = await janela.evaluate((el) => {
      const copia = el.cloneNode(true) as HTMLElement
      copia.querySelectorAll('input').forEach((i) => i.remove())
      return copia.textContent ?? ''
    })
    expect(visivel).not.toContain(CPF_MARIANA)
    expect(visivel).not.toContain('123.456.789-09')
    expect(visivel).not.toContain('Petrolina')
  })

  test('CL-01 · teclado: ↑ ↓ escolhe, Enter usa na venda; Esc fecha', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { janela } = await abrir(page)
    await expect(janela.getByRole('searchbox')).toBeFocused()
    await expect(janela.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown') // Rafael (bloqueado)
    await expect(janela.getByText('Vendas bloqueadas, fale com o gerente')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(janela).toBeVisible() // bloqueado não entra
    await page.keyboard.press('ArrowDown') // Marina
    await expect(janela.getByRole('region', { name: 'Ficha de Marina Gonçalves Lima' })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('cliente-da-venda')).toHaveText('Cliente da venda: Marina Gonçalves Lima')

    await page.keyboard.press('F1')
    await expect(janela).toBeVisible()
    await expect(janela.getByRole('button', { name: 'Tirar cliente da venda' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('cliente-da-venda')).toHaveText('Cliente da venda: Marina Gonçalves Lima')
  })

  test('CL-01 · F2 leva o texto da busca para o cadastro', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { janela } = await abrir(page)
    await janela.getByRole('searchbox').fill('87 99812')
    await page.keyboard.press('F2')
    await expect(janela).toBeHidden()
    await expect(page.getByText('F2: abriria o D14 com "87 99812"')).toBeVisible()
  })

  test('CL-01 · toque: escolhe e usa na venda; Vender sem cliente', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const { janela } = await abrir(page, '?atual=1')
    await janela.getByRole('option', { name: /Mário Sérgio/ }).tap()
    await expect(janela.getByRole('region', { name: 'Ficha de Mário Sérgio Pacheco' })).toBeVisible()
    await janela.getByRole('button', { name: /Usar na venda/ }).tap()
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('cliente-da-venda')).toHaveText('Cliente da venda: Mário Sérgio Pacheco')

    await page.reload()
    await expect(janela).toBeVisible()
    await janela.getByRole('button', { name: 'Tirar cliente da venda' }).tap()
    await expect(janela).toBeHidden()
    await expect(page.getByTestId('cliente-da-venda')).toHaveText('Venda sem cliente')
  })

  test('CL-01 · celular sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só celular')
    const { janela } = await abrir(page)
    await expect(janela.getByRole('region', { name: /Ficha de/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const caixa = await janela.boundingBox()
    expect(caixa!.width).toBeLessThanOrEqual(390)
  })
})
