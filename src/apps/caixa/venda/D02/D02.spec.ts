// D02 · Caixa livre no navegador (Playwright), nos três tamanhos (390, 1180, 1440).
// Também grava as capturas em tests/capturas/D02/<largura>.png.
import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const CAPTURAS = fileURLToPath(new URL('../../../../../tests/capturas/D02/', import.meta.url))

// Hora do servidor fixa: o relógio da tela tem de seguir o servidor, não o computador.
async function servidorEm(page: Page, iso: string) {
  await page.route('**/rest/v1/rpc/agora', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(iso) }),
  )
}

test.describe('D02 · Caixa livre', () => {
  test('captura', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-24T20:42:08.000Z') })
    await servidorEm(page, '2026-11-24T17:42:08.000-03:00')
    await page.goto('/caixa')
    await expect(page.getByText('17:42:08')).toBeVisible()
    await page.clock.pauseAt(new Date('2026-11-24T20:42:08.500Z'))
    const largura = page.viewportSize()!.width
    await page.screenshot({ path: `${CAPTURAS}${largura}.png` })
  })

  test('VE-01 · relógio com segundos na hora do servidor', async ({ page }) => {
    await servidorEm(page, '2026-11-24T17:42:08.000-03:00')
    await page.goto('/caixa')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await expect(page.getByText('Operador Arthur · terça, 24 de novembro de 2026')).toBeVisible()
    await expect(page.getByText(/^17:42:0\d$/)).toBeVisible()
    await expect(page.getByText(/^17:42:(09|1\d)$/)).toBeVisible({ timeout: 3000 })
  })

  test('VE-01 · sem mouse: F5 não recarrega, Dicas abre pelo teclado e Esc volta para a busca', async ({ page }) => {
    await servidorEm(page, '2026-11-24T17:42:08.000-03:00')
    await page.goto('/caixa')
    const busca = page.getByRole('textbox', { name: 'Buscar produto' })
    await expect(busca).toBeFocused()

    await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
    for (const k of ['F2', 'F4', 'F5']) await page.keyboard.press(k)
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1) // não recarregou
    await expect(page).toHaveURL(/\/caixa$/)
    await expect(busca).toBeFocused()

    await page.keyboard.press('Tab') // ☰
    await page.keyboard.press('Tab') // Dicas
    await expect(page.getByRole('button', { name: 'Dicas' }).filter({ visible: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Dicas' })).toBeVisible()
    await page.keyboard.press('F1') // a janela segura as teclas da tela
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/caixa$/)
  })

  test('VE-01 · Fechar caixa leva à aba Fechamento; Esc volta para a Venda', async ({ page }) => {
    await servidorEm(page, '2026-11-24T17:42:08.000-03:00')
    await page.goto('/caixa')
    await expect(page.getByRole('textbox', { name: 'Buscar produto' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab') // Fechar caixa
    await expect(page.getByRole('button', { name: 'Fechar caixa' }).filter({ visible: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/caixa\/fechamento$/)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/caixa$/)
  })

  test('topo, rodapé e situação do servidor em cada tamanho; celular sem rolagem lateral', async ({ page }) => {
    await servidorEm(page, '2026-11-24T17:42:08.000-03:00')
    await page.goto('/caixa')
    const largura = page.viewportSize()!.width
    const topo = page.getByRole('banner')
    await expect(topo.getByText('Terminal 01')).toBeVisible()
    await expect(topo.getByText('Usuário: Arthur')).toBeVisible()
    if (largura < 768) {
      // celular: aplicativos vão para o ☰ e não há rodapé
      await expect(page.getByRole('navigation', { name: 'Aplicativos' })).toBeHidden()
      await expect(page.getByRole('contentinfo')).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
    } else {
      await expect(page.getByRole('navigation', { name: 'Aplicativos' })).toBeVisible()
      await expect(page.getByRole('contentinfo').getByText('Servidor conectado')).toBeVisible()
      await expect(page.getByRole('list', { name: 'Teclas' }).getByRole('button')).toHaveCount(7)
    }
  })

  test('servidor fora do ar aparece na tela', async ({ page }) => {
    await page.route('**/rest/v1/rpc/agora', (r) => r.abort('internetdisconnected'))
    await page.goto('/caixa')
    await expect(page.getByText('Sem conexão com o servidor').filter({ visible: true })).toBeVisible()
    await expect(page.getByText('--:--:--')).toBeVisible()
  })
})
