// D23 · Caixa fechado no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01). terminal_info e a leitura do último caixa são simulados.
// Com o D01 juntado, a linha de cima é a do último caixa; sem ele, "Terminal 01 · data".
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T19:05:00-03:00'
const vitrine = (url = '/caixa/fechado') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: null,
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR,
}
const ULTIMO = [
  { id: 'cx-1', aberto_em: '2026-11-24T07:58:00-03:00', fechado_em: '2026-11-24T18:12:00-03:00', fechado_automaticamente: false, usuario: { nome: 'Arthur' } },
]

async function abrir(page: Page) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await page.route('**/rest/v1/caixas?**', (r) => r.fulfill({ json: ULTIMO }))
  await page.goto(vitrine())
  await expect(page.getByRole('heading', { level: 1, name: 'CAIXA FECHADO' })).toBeVisible()
  await expect(page.getByText(/^(Caixa de Arthur · fechado às 18:12 · 24\/11\/2026|Terminal 01 · 24\/11\/2026)$/)).toBeVisible({ timeout: 15_000 })
}

test.describe('D23 · Caixa fechado', () => {
  test('CX-01 · captura da D23', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'D23', testInfo)
  })

  test('CX-01 · "CAIXA FECHADO": não deixa lançar produto e nenhuma tecla da venda responde', async ({ page }, testInfo) => {
    await abrir(page)
    const busca = page.getByRole('textbox', { name: 'Buscar produto' })
    await expect(busca).toBeDisabled()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(page.getByRole('contentinfo')).toBeHidden()
    } else {
      await expect(page.getByRole('contentinfo').getByRole('list', { name: 'Teclas' }).getByRole('button')).toHaveCount(0)
    }
    if (testInfo.project.name === 'computador') {
      await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
      for (const k of ['F1', 'F3', 'F5', 'F6', 'F7', 'F8', 'F10', 'F11']) await page.keyboard.press(k)
      expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1) // não recarregou
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'CAIXA FECHADO' })).toBeVisible()
    }
  })

  test('CX-01 · Abrir caixa: Enter no computador, toque no tablet e celular, sai do Caixa fechado', async ({ page }, testInfo) => {
    await abrir(page)
    const botao = page.getByRole('button', { name: 'Abrir caixa' })
    if (testInfo.project.name === 'computador') {
      await expect(botao).toBeFocused()
      await page.keyboard.press('Enter')
    } else {
      await botao.tap()
    }
    // com o D01 juntado abre a janela Abrir caixa; antes dele a moldura não conhece /caixa/abrir e cai na venda
    await expect(page.getByRole('dialog', { name: 'Abrir caixa' }).or(page.getByRole('heading', { name: 'CAIXA LIVRE' }))).toBeVisible()
  })
})
