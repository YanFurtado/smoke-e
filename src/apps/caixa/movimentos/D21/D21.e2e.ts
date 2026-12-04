// D21 · Crédito do cliente no caixa no navegador (Playwright), nos três tamanhos, pela vitrine do caixa
// (moldura de verdade, sessão falsa: Arthur, operador, no Terminal 01) na página de teste /caixa/credito.
// As RPCs são simuladas; o D13 de verdade escolhe o cliente (dados de teste do próprio D13).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { buscaFalsa, fichaDe } from '../../clientes/D13/dados-teste'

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
const forma = (id: string, nome: string, tipo: string, ordem: number) => ({ id, nome, tipo, ordem, aceita_troco: tipo === 'dinheiro', max_parcelas: 1, permite_parcelar: false, saldo_cliente: 0 })

async function preparar(page: Page) {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await simularRpc(page, 'buscar_clientes', (c) => buscaFalsa((c as { p_texto: string }).p_texto))
  await simularRpc(page, 'ficha_cliente', (c) => ({ ...fichaDe((c as { p_cliente_id: string }).p_cliente_id), credito_saldo: 12 }))
  await simularRpc(page, 'formas_pagamento_caixa', [forma('f-din', 'Dinheiro', 'dinheiro', 1), forma('f-pix', 'Pix', 'pix', 2), forma('f-deb', 'Débito', 'debito', 3), forma('f-cre', 'Crédito', 'credito', 4), forma('f-prazo', 'PRAZO', 'prazo', 5)])
  await simularRpc(page, 'autorizadores', [{ id: 'u-lucas', nome: 'Lucas', perfil: 'Administrador' }])
}

test.describe('D21 · Crédito do cliente no caixa', () => {
  test('CX-02 · captura da D21', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    await page.goto(vitrine('/caixa/credito?aberto=1&cliente=c-mariana&nome=Mariana%20Albuquerque'))
    const j = page.getByRole('dialog', { name: 'Crédito do cliente' })
    await expect(j.getByText('saldo R$ 12,00')).toBeVisible({ timeout: 15_000 })
    await j.getByRole('textbox', { name: 'Valor' }).fill('50,00')
    await j.getByRole('textbox', { name: 'Observação (opcional)' }).fill('Adiantamento da encomenda do Zippo')
    await j.getByLabel('Senha').fill('1234')
    await j.getByRole('textbox', { name: 'Valor' }).focus()
    await capturarTela(page, 'D21', testInfo, { paginaInteira: false })
  })

  test('CX-02 · cliente pelo D13, forma, senha do administrador e lançamento no caixa aberto', async ({ page }, testInfo) => {
    await preparar(page)
    const autorizar = await simularRpc(page, 'autorizar', 'tok-1')
    const lancado = await simularRpc(page, 'lancar_credito_cliente', 'mov-1')
    await page.goto(vitrine('/caixa/credito?aberto=1'))
    const f1 = page.getByRole('dialog', { name: 'Identificar cliente' })
    await f1.getByRole('searchbox', { name: 'Buscar cliente' }).fill('mariana')
    await expect(f1.getByRole('option', { name: /Mariana Albuquerque/ })).toHaveAttribute('aria-selected', 'true')
    await f1.getByRole('button', { name: /Usar na venda/ }).click()
    const j = page.getByRole('dialog', { name: 'Crédito do cliente' })
    await expect(j.getByText('saldo R$ 12,00')).toBeVisible()
    await expect(j.getByRole('radio')).toHaveText(['Dinheiro', 'Pix', 'Débito', 'Crédito']) // sem PRAZO
    await j.getByRole('textbox', { name: 'Valor' }).fill('50')
    await expect(j.getByText('R$ 62,00')).toBeVisible()
    await j.getByLabel('Senha').fill('1234')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await j.getByRole('button', { name: /Lançar crédito/ }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(autorizar[0]).toMatchObject({ p_acao: 'caixa.credito_cliente', p_autorizador_id: 'u-lucas', p_senha: '1234' })
    expect(lancado[0]).toEqual({ p_caixa_id: 'cx-1', p_cliente_id: 'c-mariana', p_valor: 50, p_forma_id: 'f-din', p_token: 'tok-1', p_uuid_local: expect.stringMatching(UUID) })
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('CX-02 · resposta perdida: avisa "Sem resposta do servidor" e confirmar de novo manda o mesmo uuid', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    await simularRpc(page, 'autorizar', 'tok-1')
    const chamadas: Record<string, unknown>[] = []
    await page.route('**/rest/v1/rpc/lancar_credito_cliente', async (r, req) => {
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-headers': '*' } })
      chamadas.push(req.postDataJSON() as Record<string, unknown>)
      // a primeira chega ao banco mas a resposta se perde; a repetição recebe o lançamento que já existe
      if (chamadas.length === 1) return r.abort('connectionreset')
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*' }, json: 'mov-1' })
    })
    await page.goto(vitrine('/caixa/credito?aberto=1&cliente=c-mariana&nome=Mariana%20Albuquerque'))
    const j = page.getByRole('dialog', { name: 'Crédito do cliente' })
    await expect(j.getByText('saldo R$ 12,00')).toBeVisible({ timeout: 15_000 })
    await j.getByRole('textbox', { name: 'Valor' }).fill('50,00')
    await j.getByRole('textbox', { name: 'Observação (opcional)' }).fill('Adiantamento da encomenda do Zippo')
    await j.getByLabel('Senha').fill('1234')
    await j.getByRole('button', { name: /Lançar crédito/ }).click()
    await expect(j.getByText('Sem resposta do servidor')).toBeVisible()
    await expect(j.getByText('O crédito pode já ter sido lançado. Confirme de novo: o banco não credita duas vezes')).toBeVisible()
    await capturarTela(page, 'D21-sem-resposta', testInfo, { paginaInteira: false })
    await j.getByRole('button', { name: /Lançar crédito/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(chamadas).toHaveLength(2)
    expect(chamadas[1].p_uuid_local).toMatch(UUID)
    expect(chamadas[1].p_uuid_local).toBe(chamadas[0].p_uuid_local)
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
