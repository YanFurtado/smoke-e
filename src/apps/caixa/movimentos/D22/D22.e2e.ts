// D22 · Fechamento de caixa no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura de
// verdade, sessão falsa: Arthur no Terminal 01). As RPCs são simuladas (o e2e não grava no banco).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, FORMAS, resumoExemplo, TERMINAL_INFO } from './exemplo'

const vitrine = (url = '/caixa/fechamento') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

async function preparar(page: Page, o: { agora?: string; resumo?: ReturnType<typeof resumoExemplo>; cego?: boolean } = {}) {
  await fixarHora(page, o.agora ?? AGORA, { parado: true })
  await simularRpc(page, 'terminal_info', TERMINAL_INFO)
  const resumo = await simularRpc(page, 'resumo_caixa', o.resumo ?? resumoExemplo())
  await simularRpc(page, 'vendas_abertas', (corpo) =>
    (corpo as { p_tipo: string }).p_tipo === 'dav' ? [{ id: 'v2', posicao: 2, qtd_itens: 3, total: 40, credito_troca: 0, aberta_em: AGORA, cliente_id: null, cliente_primeiro_nome: null }] : [],
  )
  await page.route('**/rest/v1/configuracoes?**', (r) => r.fulfill({ json: o.cego ? { fechamento_cego: true } : { fechamento_cego: false } }))
  await page.route('**/rest/v1/caixas?**', (r) => r.fulfill({ json: [] }))
  return resumo
}

async function abrir(page: Page) {
  await page.goto(vitrine())
  await expect(page.getByText('Caixa de Arthur · aberto às 07:58 · 24/11/2026')).toBeVisible({ timeout: 15_000 })
}

test.describe('D22 · Fechamento de caixa', () => {
  test('CX-06 · captura da D22', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    await abrir(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'D22', testInfo, { paginaInteira: testInfo.project.name === 'celular' })
  })

  test('CX-06 · valores puxados do sistema: por forma, DAV, NFC-e, total e gaveta; comprovante com as seções', async ({ page }, testInfo) => {
    await preparar(page)
    await abrir(page)
    await expect(page.getByText('R$ 6.361,70').first()).toBeVisible()
    await expect(page.getByText('R$ 734,50').first()).toBeVisible()
    await expect(page.getByText('38 vendas · 1 cancelado (R$ 45,00)')).toBeVisible()
    const formas = page.getByRole('region', { name: 'Recebido por forma de pagamento' })
    await expect(formas.getByText('PRAZO (líquido)')).toBeVisible()
    await expect(formas.getByText('Crédito do cliente')).toBeVisible()
    const bobina = page.getByRole('document', { name: 'Comprovante de fechamento' })
    for (const secao of ['DAV', 'NFC-e', 'TOTALIZADORES', 'RECEBIDO DE CLIENTES', 'SANGRIAS E SUPRIMENTOS', 'GAVETA']) {
      await expect(bobina.getByText(secao, { exact: true })).toBeVisible()
    }
    await expect(bobina.getByText('DIVERGÊNCIA')).toHaveCount(0)
    // Cancelados e PRAZO vendido/abatido (resumo_caixa: davs_cancelados, prazo_bruto, prazo_abatido)
    await expect(bobina.getByText('Cancelados 1')).toBeVisible()
    await expect(bobina.getByText('Abatido')).toBeVisible()
    // na tela: o abatido embaixo do PRAZO e os cancelados no quadro do DAV
    await expect(page.getByRole('region', { name: 'Recebido por forma de pagamento' }).getByText('Abatido')).toBeVisible()
    await expect(page.getByText('38 vendas · 1 cancelado (R$ 45,00)')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Movimentos do caixa' }).getByText(/Abatido|cancelad/i)).toHaveCount(0)
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
  })

  test('CX-06 · Fechar caixa: confirma "Fechar o caixa de Arthur?" e fecha pelo servidor', async ({ page }, testInfo) => {
    await preparar(page)
    const chamadas = await simularRpc(page, 'fechar_caixa', resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }))
    await abrir(page)
    const botao = page.getByRole('button', { name: 'Fechar caixa' }).filter({ visible: true })
    if (testInfo.project.use.hasTouch) await botao.tap()
    else await botao.click()
    const sn = page.getByRole('dialog')
    await expect(sn.getByText('Fechar o caixa de Arthur?')).toBeVisible()
    await expect(sn.getByText('Total recebido R$ 6.361,70, já sem as devoluções.')).toBeVisible()
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await sn.getByRole('button', { name: 'Fechar caixa' }).tap()
    await expect(page.getByText('Fechado às 18:12 de 24/11/2026.', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Imprimir comprovante' }).filter({ visible: true })).toBeVisible()
    expect(chamadas).toEqual([{ p_caixa_id: 'cx-1' }])
  })

  test('CX-06 · fechamento cego: só a contagem na tela, sem esperado, diferença nem totais', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page, { cego: true })
    await abrir(page)
    await expect(page.getByText('Fechamento cego · digite o que contou')).toBeVisible()
    const corpo = await page.locator('body').innerText()
    for (const v of ['6.361,70', '4.806,70', '1.939,00', '734,50', '1.259,50', '2.016,00', '1.142,80', '280,35']) expect(corpo).not.toContain(v)
    expect(corpo).not.toMatch(/Sistema|Esperado|Diferença|Total recebido|Dinheiro na gaveta|Comprovante/)
    await expect(page.getByRole('checkbox', { name: 'Divergência' })).toHaveCount(0)
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'D22-cego', testInfo, { paginaInteira: testInfo.project.name === 'celular' })
  })

  test('CX-06 · fechamento cego: o contado de cada forma vai ao servidor e só depois de confirmar aparecem os valores', async ({ page }, testInfo) => {
    await preparar(page, { cego: true })
    const chamadas = await simularRpc(page, 'fechar_caixa', resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }))
    await abrir(page)
    const contado: Record<string, string> = { Dinheiro: '734,5', Pix: '2016', Débito: '1142,8', Crédito: '1968,4', 'Crédito do cliente': '60', 'PRAZO (líquido)': '280,35' }
    for (const [rotulo, v] of Object.entries(contado)) await page.getByLabel(rotulo, { exact: true }).fill(v)
    const botao = page.getByRole('button', { name: 'Fechar caixa' }).filter({ visible: true })
    if (testInfo.project.use.hasTouch) await botao.tap()
    else await botao.click()
    const sn = page.getByRole('dialog')
    await expect(sn.getByText('Fechamento cego: o sistema confere o que você contou.')).toBeVisible()
    expect(await page.locator('body').innerText()).not.toContain('6.361,70')
    if (testInfo.project.name === 'computador') await page.keyboard.press('Enter')
    else await sn.getByRole('button', { name: 'Fechar caixa' }).tap()
    await expect(page.getByText('Fechado às 18:12 de 24/11/2026.', { exact: false })).toBeVisible()
    expect(chamadas).toEqual([
      { p_caixa_id: 'cx-1', p_valores_informados: { [FORMAS.dinheiro]: 734.5, [FORMAS.pix]: 2016, [FORMAS.debito]: 1142.8, [FORMAS.credito]: 1968.4, [FORMAS.credito_cliente]: 60, [FORMAS.prazo]: 280.35 } },
    ])
  })

  test('CX-06 · venda aberta bloqueia: "Há venda em andamento" vindo do servidor', async ({ page }) => {
    await preparar(page, { resumo: resumoExemplo({ vendas_abertas: 1 }) })
    await abrir(page)
    await expect(page.getByText('Há venda em andamento')).toBeVisible()
    await expect(page.getByText('Venda 2 do DAV está aberta')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fechar caixa' }).filter({ visible: true })).toBeDisabled()
  })

  test('CX-06 · aviso a partir das 23:30', async ({ page }) => {
    await preparar(page, { agora: '2026-11-24T23:34:00-03:00' })
    await abrir(page)
    await expect(page.getByText('Este caixa fecha sozinho à meia-noite')).toBeVisible()
    await expect(page.getByText('São 23:34 · fecha com a hora 23:59 de 24/11/2026')).toBeVisible()
  })

  test('CX-06 · divergência: forma, contado, motivo e observação vão ao banco', async ({ page }) => {
    await preparar(page)
    const chamadas = await simularRpc(page, 'lancar_divergencia', 'div-1')
    await abrir(page)
    await page.getByRole('checkbox', { name: 'Divergência' }).check()
    await page.getByLabel('Valor contado').fill('729,50')
    await expect(page.getByLabel('Diferença', { exact: true })).toHaveText('-5,00')
    await page.getByLabel('Observação').fill('Conferido com a Carla')
    await page.getByRole('button', { name: 'Lançar divergência' }).click()
    await expect.poll(() => chamadas.length).toBe(1)
    expect(chamadas[0]).toEqual({ p_caixa_id: 'cx-1', p_forma_id: FORMAS.dinheiro, p_valor_contado: 729.5, p_motivo: 'Troco dado a mais', p_observacao: 'Conferido com a Carla' })
  })

  test('CX-06 · Esc volta para a venda', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await preparar(page)
    await abrir(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })
})
