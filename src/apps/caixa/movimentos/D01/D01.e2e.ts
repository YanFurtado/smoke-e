// D01 · Abrir caixa no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de verdade,
// sessão falsa: Arthur no Terminal 01). terminal_info e abrir_caixa são simulados (o e2e não grava no banco).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const SERVIDOR = '2026-11-24T07:58:00-03:00'
const vitrine = (url = '/caixa/abrir') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: null as null | Record<string, unknown>,
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR,
}

async function preparar(page: Page, info = INFO) {
  await fixarHora(page, SERVIDOR, { parado: true })
  // último caixa fechado do terminal (leitura da tabela caixas): nenhum
  await page.route('**/rest/v1/caixas?**', (r) => r.fulfill({ json: [] }))
  return simularRpc(page, 'terminal_info', info)
}

async function abrir(page: Page) {
  await page.goto(vitrine())
  const janela = page.getByRole('dialog', { name: 'Abrir caixa' })
  await expect(janela.getByRole('textbox', { name: 'Usuário' })).toHaveValue('Arthur', { timeout: 15_000 })
  return janela
}

test.describe('D01 · Abrir caixa', () => {
  test('CX-01 · captura da D01 com "Senha incorreta"', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    await simularRpc(page, 'abrir_caixa', { code: 'P0001', message: 'Senha incorreta', hint: 'senha_incorreta', details: null }, { status: 400 })
    const janela = await abrir(page)
    await janela.getByLabel('Senha').fill('123456')
    await janela.getByRole('button', { name: /Abrir caixa/ }).click()
    await expect(janela.getByText('Senha incorreta')).toBeVisible()
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'D01', testInfo, { paginaInteira: false })
  })

  test('CX-01 · usuário fixo só leitura, fundo sugerido; Abrir caixa manda terminal, senha e fundo e vai ao Caixa livre', async ({ page }, testInfo) => {
    await preparar(page)
    const chamadas = await simularRpc(page, 'abrir_caixa', 'cx-novo')
    const janela = await abrir(page)
    await expect(janela.getByText('Terminal 01 · 24/11/2026')).toBeVisible()
    await expect(janela.getByRole('textbox', { name: 'Usuário' })).toHaveAttribute('readonly', '')
    await expect(janela.getByRole('textbox', { name: 'Fundo de troco' })).toHaveValue('150,00')
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    // depois de abrir, o terminal tem caixa
    await page.unroute('**/rest/v1/rpc/terminal_info')
    await simularRpc(page, 'terminal_info', { ...INFO, caixa: { id: 'cx-novo', aberto_em: SERVIDOR, usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 120 } })
    const fundo = janela.getByRole('textbox', { name: 'Fundo de troco' })
    await fundo.fill('120')
    const senha = janela.getByLabel('Senha')
    await senha.fill('1234')
    if (testInfo.project.name === 'computador') await senha.press('Enter')
    else await janela.getByRole('button', { name: /Abrir caixa/ }).tap()
    await expect(page.getByRole('heading', { level: 1, name: 'CAIXA LIVRE' })).toBeVisible()
    expect(chamadas).toEqual([{ p_terminal_id: 'term-pnz-01', p_senha: '1234', p_fundo_troco: 120 }])
  })

  test('CX-01 · usuário inativo não entra', async ({ page }) => {
    await preparar(page, { ...INFO, usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: false } })
    const janela = await abrir(page)
    await expect(janela.getByText('Usuário inativo')).toBeVisible()
    await expect(janela.getByRole('button', { name: /Abrir caixa/ })).toBeDisabled()
  })

  test('CX-01 · Esc fecha a janela', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await preparar(page)
    await abrir(page)
    await expect(page.getByLabel('Senha')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
