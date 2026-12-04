// D20 · Sangria e suprimento no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de
// verdade, sessão falsa: Arthur no Terminal 01) na página de teste /caixa/movimento. RPCs simuladas.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const AGORA = '2026-11-24T17:45:00-03:00'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const vitrine = (url: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`
const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 },
  fundo_troco_sugerido: 200,
  aviso_meia_noite: false,
  agora: AGORA,
}

async function abrir(page: Page, tipo: 'sangria' | 'suprimento') {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await simularRpc(page, 'resumo_caixa', { dinheiro_gaveta: 1559.5 })
  await page.goto(vitrine(`/caixa/movimento?tipo=${tipo}`))
  const janela = page.getByRole('dialog', { name: tipo === 'sangria' ? 'Sangria' : 'Suprimento' })
  await expect(janela.getByText('R$ 1.559,50')).toBeVisible({ timeout: 15_000 })
  await expect(janela.getByText('Caixa de Arthur · Terminal 01')).toBeVisible()
  return janela
}

test.describe('D20 · Sangria e suprimento', () => {
  test('CX-02 · captura da D20 (sangria)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const janela = await abrir(page, 'sangria')
    await janela.getByRole('textbox', { name: 'Valor' }).fill('800,00')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Depósito no banco')
    await expect(janela.getByText('24/11/2026 17:45')).toBeVisible()
    await capturarTela(page, 'D20', testInfo, { paginaInteira: false })
  })

  test('CX-02 · sangria: valor + justificativa vão ao banco no caixa aberto', async ({ page }, testInfo) => {
    const janela = await abrir(page, 'sangria')
    const chamadas = await simularRpc(page, 'sangria', 'mov-1')
    await janela.getByRole('textbox', { name: 'Valor' }).fill('800')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Depósito no banco')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await janela.getByRole('button', { name: /Confirmar/ }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(chamadas).toEqual([{ p_caixa_id: 'cx-1', p_valor: 800, p_justificativa: 'Depósito no banco', p_destino: 'conta_banco', p_uuid_local: expect.stringMatching(UUID) }])
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('CX-02 · suprimento sem permissão: senha do supervisor e repete com o token', async ({ page }, testInfo) => {
    const janela = await abrir(page, 'suprimento')
    // sem token o banco pede a senha do supervisor; com o token grava
    const chamadas: Record<string, unknown>[] = []
    await simularRpc(page, 'suprimento', (corpo) => {
      chamadas.push(corpo as Record<string, unknown>)
      return 'mov-2'
    })
    await page.route('**/rest/v1/rpc/suprimento', async (r, req) => {
      const corpo = req.method() === 'POST' ? (req.postDataJSON() as { p_token?: string }) : null
      if (corpo && !corpo.p_token) {
        chamadas.push(corpo)
        return r.fulfill({
          status: 400,
          headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*' },
          json: { code: 'P0001', message: 'Esta função pede a senha do supervisor', hint: 'senha_supervisor', details: 'caixa.suprimento' },
        })
      }
      return r.fallback()
    })
    await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
    const autorizar = await simularRpc(page, 'autorizar', 'tok-1')
    await janela.getByRole('textbox', { name: 'Valor' }).fill('100')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Troco em moedas')
    await janela.getByRole('button', { name: /Confirmar/ }).click()
    const senha = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(senha.getByText('Suprimento de R$ 100,00')).toBeVisible()
    await senha.getByLabel('Senha de Carla').fill('4321')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await senha.getByRole('button', { name: /Autorizar/ }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(autorizar[0]).toMatchObject({ p_acao: 'caixa.suprimento', p_autorizador_id: 'u-carla', p_senha: '4321' })
    expect(chamadas.at(-1)).toMatchObject({ p_caixa_id: 'cx-1', p_valor: 100, p_token: 'tok-1', p_uuid_local: expect.stringMatching(UUID) })
    // sem token e com token, a mesma operação: o mesmo uuid
    expect(new Set(chamadas.map((c) => c.p_uuid_local)).size).toBe(1)
  })

  test('CX-02 · resposta perdida: avisa "Sem resposta do servidor" e confirmar de novo manda o mesmo uuid', { tag: '@captura' }, async ({ page }, testInfo) => {
    const janela = await abrir(page, 'sangria')
    const chamadas: Record<string, unknown>[] = []
    await page.route('**/rest/v1/rpc/sangria', async (r, req) => {
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*' } })
      chamadas.push(req.postDataJSON() as Record<string, unknown>)
      // a primeira chega ao banco mas a resposta se perde; a repetição recebe a sangria que já existe
      if (chamadas.length === 1) return r.abort('connectionreset')
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*' }, json: 'mov-1' })
    })
    await janela.getByRole('textbox', { name: 'Valor' }).fill('800,00')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Depósito no banco')
    await janela.getByRole('button', { name: /Confirmar/ }).click()
    await expect(janela.getByText('Sem resposta do servidor')).toBeVisible()
    await expect(janela.getByText('A sangria pode já ter sido gravada. Confirme de novo: o banco não lança duas vezes')).toBeVisible()
    await capturarTela(page, 'D20-sem-resposta', testInfo, { paginaInteira: false })
    await janela.getByRole('button', { name: /Confirmar/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(chamadas).toHaveLength(2)
    expect(chamadas[1].p_uuid_local).toMatch(UUID)
    expect(chamadas[1].p_uuid_local).toBe(chamadas[0].p_uuid_local)
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('CX-02 · Esc fecha a janela', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page, 'sangria')
    await expect(page.getByRole('textbox', { name: 'Valor' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
