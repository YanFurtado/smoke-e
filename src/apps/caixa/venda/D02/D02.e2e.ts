// D02 · Caixa livre no navegador (Playwright), nos três tamanhos: celular 390, tablet 1180, computador 1440.
// Pela vitrine do caixa: moldura e telas de verdade, sessão falsa (Arthur no Terminal 01), sem login no Auth.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'
const vitrine = (url = '/caixa') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function abrir(page: Page) {
  // a aba Fechamento (D22) pergunta a situação do terminal: sem caixa aberto, sem ir ao banco
  await simularRpc(page, 'terminal_info', {
    terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
    loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
    usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
    caixa: null,
    fundo_troco_sugerido: 200,
    aviso_meia_noite: false,
    agora: SERVIDOR,
  })
  await page.goto(vitrine())
  await expect(page.getByRole('heading', { level: 1, name: 'CAIXA LIVRE' })).toBeVisible()
}

test.describe('D02 · Caixa livre', () => {
  test('VE-01 · captura da D02', { tag: '@captura' }, async ({ page }, testInfo) => {
    await fixarHora(page, SERVIDOR, { parado: true })
    await abrir(page)
    // folga para a 1ª resposta do servidor (Vite frio pode recusar a 1ª carga do supabase-js)
    await expect(page.getByText(/^17:42:0\d$/)).toBeVisible({ timeout: 15_000 })
    await capturarTela(page, 'D02', testInfo)
  })

  test.describe('com o computador em outro fuso', () => {
    // a hora mostrada é a do servidor, no fuso da loja, não a do computador
    test.use({ timezoneId: 'Asia/Tokyo' })

    test('VE-01 · "CAIXA LIVRE", "Operador nome · data" e relógio com segundos na hora do servidor', async ({ page }) => {
      await fixarHora(page, SERVIDOR)
      await abrir(page)
      await expect(page.getByText('Operador Arthur · terça, 24 de novembro de 2026')).toBeVisible()
      // o relógio do teste anda desde o fixarHora: a hora já passou de 17:42:08 quando a página responde
      const relogio = page.locator('time')
      await expect(relogio).toHaveText(/^17:4\d:\d\d$/, { timeout: 15_000 })
      const segundos = (t: string) => t.split(':').reduce((s, p) => s * 60 + Number(p), 0)
      const antes = segundos(await relogio.innerText())
      await page.clock.runFor(3000)
      await expect.poll(async () => segundos(await relogio.innerText()) - antes).toBeGreaterThanOrEqual(3)
    })
  })

  test('VE-01 · topo e rodapé: terminal, "Usuário: nome", aplicativos, teclas e servidor', async ({ page }, testInfo) => {
    await fixarHora(page, SERVIDOR)
    await abrir(page)
    const topo = page.getByRole('banner')
    await expect(topo.getByText('Terminal 01')).toBeVisible()
    await expect(topo.getByText('Usuário: Arthur')).toBeVisible()
    if (testInfo.project.name === 'celular') {
      // celular: aplicativos vão para o menu ☰ e não há rodapé; nada de rolagem lateral
      await expect(page.getByRole('navigation', { name: 'Aplicativos' })).toBeHidden()
      await expect(page.getByRole('contentinfo')).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    } else {
      await expect(page.getByRole('navigation', { name: 'Aplicativos' }).getByRole('link')).toHaveText([
        'Frente de caixa',
        'Cupom fiscal',
        'Retaguarda',
      ])
      const rodape = page.getByRole('contentinfo')
      await expect(rodape.getByRole('list', { name: 'Teclas' }).getByRole('button')).toHaveText([
        'F1Cliente',
        'F3Pagamento',
        'F6Cancelar cupom',
        'F7Nova venda',
        'F8Trocar venda',
        'F10Alterar valor',
        'F11Menu',
      ])
      await expect(rodape.getByRole('status')).toHaveText('Servidor conectado', { timeout: 15_000 })
    }
  })

  test('VE-01 · sem mouse: F2, F4 e F5 não fazem nada; Dicas pelo teclado; Esc fecha e volta à busca', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await fixarHora(page, SERVIDOR)
    await abrir(page)
    const busca = page.getByRole('textbox', { name: 'Buscar produto' })
    await expect(busca).toBeFocused()

    await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
    for (const k of ['F2', 'F4', 'F5']) await page.keyboard.press(k)
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1) // não recarregou
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(busca).toBeFocused()

    await page.keyboard.press('Tab') // ☰
    await page.keyboard.press('Tab') // Dicas
    await expect(page.getByRole('button', { name: 'Dicas' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Dicas' })).toBeVisible()
    await page.keyboard.press('F5') // nem com a janela aberta
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(busca).toBeFocused()
  })

  test('VE-01 · Fechar caixa pelo teclado leva à aba Fechamento; Esc volta para a Venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await fixarHora(page, SERVIDOR)
    await abrir(page)
    await expect(page.getByRole('textbox', { name: 'Buscar produto' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab') // Fechar caixa
    await expect(page.getByRole('button', { name: 'Fechar caixa' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tab', { name: 'Fechamento de caixa' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tab', { name: 'Venda' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })

  test('VE-01 · toque: Dicas abre e fecha; Fechar caixa leva à aba Fechamento', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await fixarHora(page, SERVIDOR)
    await abrir(page)
    await page.getByRole('button', { name: 'Dicas' }).filter({ visible: true }).tap()
    const dicas = page.getByRole('dialog', { name: 'Dicas' })
    await expect(dicas).toBeVisible()
    await dicas.getByRole('button', { name: 'Fechar' }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Fechar caixa' }).filter({ visible: true }).tap()
    await expect(page.getByRole('tab', { name: 'Fechamento de caixa' })).toHaveAttribute('aria-selected', 'true')
  })

  test('VE-01 · servidor fora do ar: não inventa hora e avisa', async ({ page }) => {
    await page.route('**/rest/v1/rpc/agora', (r) => r.abort('internetdisconnected'))
    await abrir(page)
    await expect(page.getByText('Sem conexão com o servidor').filter({ visible: true })).toBeVisible()
    await expect(page.getByText('--:--:--')).toBeVisible()
  })
})
