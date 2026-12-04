// D11 · Menu principal no navegador, nos três tamanhos. Pela vitrine do caixa, na rota de desenvolvimento
// /caixa/menu (barra com ☰ e F11 no rodapé, como na venda). autorizadores e autorizar são simulados.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T17:42:08-03:00'

async function abrir(page: Page, aberto = false) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await page.goto(`/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(`/caixa/menu${aberto ? '?aberto=1' : ''}`)}`)
  if (!aberto) await expect(page.getByRole('main').getByRole('textbox', { name: 'Buscar produto' })).toBeFocused()
}

const menu = (page: Page) => page.getByRole('menu', { name: 'Menu principal' })
const item = (page: Page, nome: string) => menu(page).getByRole('menuitem', { name: new RegExp(`^${nome}`) })

test.describe('D11 · Menu principal', () => {
  test('VE-07 · captura da D11', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, true)
    await expect(item(page, 'Suprimento')).toBeFocused()
    await page.keyboard.press('ArrowDown') // Sangria, como no FigCraft
    await expect(item(page, 'Sangria')).toBeFocused()
    if (testInfo.project.name !== 'celular') {
      await expect(page.getByRole('contentinfo').getByRole('status')).toHaveText('Servidor conectado', { timeout: 15_000 })
    }
    await capturarTela(page, 'D11', testInfo, { paginaInteira: false })
  })

  test('VE-07 · sem mouse: F11 abre, setas e Enter escolhem; Esc fecha e volta à busca', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.keyboard.press('F11')
    await expect(menu(page).getByRole('menuitem')).toHaveCount(12)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'Escolhido' })).toHaveText('Escolhido: troca')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.keyboard.press('F11')
    await page.keyboard.press('F10') // tecla mostrada no item
    await expect(page.getByRole('status').filter({ hasText: 'Escolhido' })).toHaveText('Escolhido: alterar_valor')

    await page.keyboard.press('F11')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Venda' })).toBeVisible()
    await expect(page.getByRole('main').getByRole('textbox', { name: 'Buscar produto' })).toBeFocused()
  })

  test('VE-07 · no navegador o botão ☰ abre o menu; Configurações pede o supervisor', async ({ page }, testInfo) => {
    await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla Menezes', perfil: 'Supervisor de caixa' }])
    const autorizar = await simularRpc(page, 'autorizar', 'token-abc')
    await abrir(page)
    const toque = !!testInfo.project.use.hasTouch
    const botao = page.getByRole('main').getByRole('button', { name: 'Menu principal' })
    if (toque) await botao.tap()
    else await botao.click()
    const config = item(page, 'Configurações')
    await expect(config).toContainText('Senha do supervisor')
    if (toque) await config.tap()
    else await config.click()
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha.getByText('Carla Menezes').first()).toBeVisible()
    await senha.getByLabel(/Senha/).fill('1234')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'Escolhido' })).toHaveText('Escolhido: configuracoes · token token-abc')
    expect(autorizar[0]).toMatchObject({ p_acao: 'caixa.configuracoes', p_autorizador_id: 'u-carla', p_senha: '1234' })
  })

  test('celular: os aplicativos ficam no menu ☰ e levam ao Cupom fiscal; sem rolagem lateral', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só celular')
    // Cupom fiscal (/caixa/nfce) é a venda em modo NFC-e (N01): ela lê as vendas abertas e a próxima NFC-e do terminal
    await simularRpc(page, 'vendas_abertas', [])
    await simularRpc(page, 'proxima_nfce', [{ serie: 1, numero: 4823 }])
    await abrir(page, true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const apps = page.getByRole('navigation', { name: 'Aplicativos' }).filter({ has: page.getByText('Cupom fiscal') })
    await expect(apps.getByRole('link')).toHaveText(['Frente de caixa', 'Cupom fiscal', 'Retaguarda'])
    await expect(apps.getByRole('link', { name: 'Frente de caixa' })).toHaveAttribute('aria-current', 'page')
    await apps.getByRole('link', { name: 'Cupom fiscal' }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Notas emitidas' })).toBeVisible()
  })
})
