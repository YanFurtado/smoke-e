// D20b · Sangria para pagar fornecedor no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de
// verdade, sessão falsa: Arthur no Terminal 01) na página de teste da D20 (/caixa/movimento). RPCs simuladas.
import type { Locator, Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const AGORA = '2026-11-24T17:45:00-03:00'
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
const conta = (id: string, fornecedor: string, documento: string, valor: number, vencimento: string) => ({
  id,
  fornecedor,
  descricao: 'Compra',
  categoria: 'Mercadoria',
  documento,
  valor,
  pago_valor: 0,
  falta: valor,
  vencimento,
  situacao: 'aberta',
  vencida: false,
})
const CONTAS = [
  conta('cp-1', 'Distribuidora Sertão Tabacaria', 'NF-e 001.245', 380, '2026-11-26'),
  conta('cp-2', 'Zomo Brasil Comércio', 'NF-e 88.412', 1240, '2026-12-02'),
  conta('cp-3', 'Papelito Indústria', 'NF-e 5.310', 615.5, '2026-12-10'),
]

/** A linha da conta: linha da tabela no tablet e no computador, cartão no celular. */
const linha = (janela: Locator, nome: RegExp) => janela.getByRole('row', { name: nome }).or(janela.getByRole('option', { name: nome }))

async function abrir(page: Page) {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await simularRpc(page, 'resumo_caixa', { dinheiro_gaveta: 1559.5, movimentos: [] })
  await simularRpc(page, 'contas_pagar_lista', CONTAS)
  await page.goto(vitrine('/caixa/movimento?tipo=sangria'))
  const janela = page.getByRole('dialog', { name: 'Sangria' })
  await expect(janela.getByText('R$ 1.559,50')).toBeVisible({ timeout: 15_000 })
  await janela.getByRole('radio', { name: 'Pagamento a fornecedor' }).click()
  await expect(linha(janela, /Distribuidora Sertão Tabacaria/)).toBeVisible()
  return janela
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

test.describe('D20b · Sangria para pagar fornecedor', () => {
  test('FI-04 · captura da D20b', { tag: '@captura' }, async ({ page }, testInfo) => {
    const janela = await abrir(page)
    await linha(janela, /Distribuidora Sertão Tabacaria/).click()
    await expect(janela.getByRole('textbox', { name: 'Valor' })).toHaveValue('380,00')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Entregador da Distribuidora Sertão, nota 001.245')
    await janela.getByRole('textbox', { name: 'Valor' }).focus()
    await capturarTela(page, 'D20b', testInfo, { paginaInteira: false })
  })

  test('FI-04 · a sangria vai com o destino de fornecedor e a conta escolhida', async ({ page }, testInfo) => {
    const janela = await abrir(page)
    const chamadas = await simularRpc(page, 'sangria', 'mov-1')
    await linha(janela, /Zomo Brasil Comércio/).click()
    await expect(janela.getByRole('textbox', { name: 'Valor' })).toHaveValue('1.240,00')
    await janela.getByRole('textbox', { name: 'Valor' }).fill('1000')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Adiantamento do pedido')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await janela.getByRole('button', { name: /Confirmar sangria/ }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(chamadas).toEqual([
      { p_caixa_id: 'cx-1', p_valor: 1000, p_justificativa: 'Adiantamento do pedido', p_destino: 'pagamento_fornecedor', p_conta_pagar_id: 'cp-2', p_uuid_local: expect.stringMatching(UUID) },
    ])
  })

  test('FI-04 · sem escolher a conta não envia', async ({ page }, testInfo) => {
    const janela = await abrir(page)
    const chamadas = await simularRpc(page, 'sangria', 'mov-1')
    await janela.getByRole('textbox', { name: 'Valor' }).fill('50')
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Teste')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await janela.getByRole('button', { name: /Confirmar sangria/ }).tap()
    await expect(janela.getByText('Escolha a conta a pagar')).toBeVisible()
    expect(chamadas).toEqual([])
  })

  test('FI-04 · duas confirmações seguidas gravam uma vez só', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const janela = await abrir(page)
    const chamadas: unknown[] = []
    await page.route('**/rest/v1/rpc/sangria', async (r, req) => {
      chamadas.push(req.postDataJSON())
      await new Promise((f) => setTimeout(f, 400))
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': req.headers()['origin'] ?? '*' }, json: 'mov-1' })
    })
    await linha(janela, /Distribuidora Sertão Tabacaria/).click()
    await janela.getByRole('textbox', { name: 'Justificativa' }).fill('Nota 001.245')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(chamadas).toHaveLength(1)
  })

  test('FI-04 · celular sem rolagem lateral e a lista de contas vira cartões', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'celular', 'só no celular')
    const janela = await abrir(page)
    await expect(linha(janela, /Distribuidora Sertão Tabacaria/)).toContainText('NF-e 001.245 · vence 26/11/2026')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('FI-04 · Esc fecha a janela', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await abrir(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
