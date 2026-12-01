// D19 · Devolução no navegador (Playwright), nos três tamanhos, pela vitrine do caixa: abre pelo menu ⋯ do D16.
// DAV 001481 (João Sampaio) a prazo em 2x e DAV 001477 pago no Pix, sem cliente. As RPCs são simuladas (o e2e não grava no banco).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'

const vitrine = (url = '/caixa/davs') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

const item = (id: string, descricao: string, qtd: number, preco: number) => ({
  id,
  produto_id: `p-${id}`,
  codigo: 1,
  descricao,
  unidade: 'UN',
  quantidade: qtd,
  preco_tabela: preco,
  preco_unitario: preco,
  total: qtd * preco,
  cancelado: false,
  criado_em: AGORA,
})

const PRAZO = {
  subtotal: 334,
  desconto_valor: 10,
  total: 324,
  data_limite_troca: '2026-12-24',
  pagamentos: [{ id: 'pg1', forma_id: 'f-prazo', forma: 'PRAZO', tipo: 'prazo', valor: 324, parcelas: 2, ativo: true }],
  titulos: [
    { id: 't1', parcela: 1, total_parcelas: 2, vencimento: '2026-12-18', valor: 162, principal_aberto: 162, situacao: 'aberto' },
    { id: 't2', parcela: 2, total_parcelas: 2, vencimento: '2027-01-18', valor: 162, principal_aberto: 162, situacao: 'aberto' },
  ],
  itens: [item('i1', 'Isqueiro Zippo Classic Brushed Chrome', 1, 289), item('i2', 'Dichavador metal 4 partes 50 mm', 1, 45)],
}
const PIX = {
  subtotal: 18,
  desconto_valor: 0,
  total: 17.1,
  data_limite_troca: '2026-12-24',
  cliente: null,
  cliente_id: null,
  pagamentos: [{ id: 'pg1', forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', valor: 17.1, parcelas: 1, ativo: true }],
  titulos: [],
  itens: [item('p1', 'Seda Zomo King Size Rosa', 2, 5), item('p2', 'OCB King Size Slim Premium', 1, 8)],
}
const ITENS: Record<string, unknown[]> = {
  'v-1481': [
    { venda_item_id: 'i1', produto_id: 'p-i1', descricao: 'Isqueiro Zippo Classic Brushed Chrome', vendida: 1, ja_devolvida: 0, disponivel: 1, valor_unitario: 280.35 },
    { venda_item_id: 'i2', produto_id: 'p-i2', descricao: 'Dichavador metal 4 partes 50 mm', vendida: 1, ja_devolvida: 0, disponivel: 1, valor_unitario: 43.65 },
  ],
  'v-1477': [
    { venda_item_id: 'p1', produto_id: 'x1', descricao: 'Seda Zomo King Size Rosa', vendida: 2, ja_devolvida: 0, disponivel: 2, valor_unitario: 4.75 },
    { venda_item_id: 'p2', produto_id: 'x2', descricao: 'OCB King Size Slim Premium', vendida: 1, ja_devolvida: 0, disponivel: 1, valor_unitario: 7.6 },
  ],
}

async function preparar(page: Page, o: { pedeSenha?: boolean } = {}) {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'vendas_emitidas', LISTA)
  await simularRpc(page, 'venda_detalhe', (corpo) => {
    const id = (corpo as { p_venda_id: string }).p_venda_id
    return { ...detalheExemplo(id), ...(id === 'v-1481' ? PRAZO : id === 'v-1477' ? PIX : {}) }
  })
  await simularRpc(page, 'itens_para_troca', (corpo) => ITENS[(corpo as { p_venda_id: string }).p_venda_id] ?? [])
  await page.route('**/rest/v1/configuracoes?**', (r) => r.fulfill({ json: { troca_prazo_dias: 30, devolucao_pede_senha: !!o.pedeSenha, troca_volta_estoque: true } }))
  await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  const autorizar = await simularRpc(page, 'autorizar', 'token-1')
  // O "banco" faz a conta da P10 e devolve {id, valor, abatido, reembolsado}, como registrar_devolucao.
  const devolver = await simularRpc(page, 'registrar_devolucao', (corpo) => {
    const c = corpo as { p_venda_id: string; p_itens: { venda_item_id: string; quantidade: number }[] }
    const base = (ITENS[c.p_venda_id] ?? []) as { venda_item_id: string; valor_unitario: number }[]
    const valor = Math.round(c.p_itens.reduce((t, i) => t + i.quantidade * (base.find((b) => b.venda_item_id === i.venda_item_id)?.valor_unitario ?? 0), 0) * 100) / 100
    const abatido = c.p_venda_id === 'v-1481' ? Math.min(valor, 324) : 0
    return { id: 'dev-1', valor, abatido, reembolsado: Math.round((valor - abatido) * 100) / 100 }
  })
  await page.goto(vitrine())
  await expect(page.getByRole('radio', { name: /Todos/ })).toContainText('12', { timeout: 15_000 })
  return { autorizar, devolver }
}

async function abrirJanela(page: Page, testInfo: { project: { name: string; use: { hasTouch?: boolean } } }, numero: string) {
  const linha = page.getByText(numero, { exact: true }).first()
  if (testInfo.project.use.hasTouch) await linha.tap()
  else await linha.click()
  const detalhe = page.getByRole('region', { name: 'Detalhe da venda' })
  await expect(detalhe.getByText(`DAV ${numero}`)).toBeVisible()
  if (testInfo.project.name === 'celular') await detalhe.getByRole('button', { name: 'Ações do DAV' }).tap()
  else await page.getByRole('button', { name: `Ações do DAV ${numero}` }).click()
  await page.getByRole('menuitem', { name: 'Devolução', exact: true }).click()
  const j = page.getByRole('dialog', { name: 'Devolução' })
  await expect(j.getByText(`DAV ${numero}`)).toBeVisible()
  return j
}

async function marcar(j: ReturnType<Page['getByRole']>, nome: string, toque: boolean) {
  const c = j.getByRole('checkbox', { name: nome })
  if (toque) await c.locator('xpath=ancestor::label').tap()
  else await c.check()
}

test.describe('D19 · Devolução', () => {
  test('CX-05 · captura da D19 (venda a prazo abatendo a parcela, com senha do supervisor)', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page, { pedeSenha: true })
    const j = await abrirJanela(page, testInfo, '001481')
    const toque = !!testInfo.project.use.hasTouch
    await marcar(j, 'Dichavador metal 4 partes 50 mm', toque)
    await expect(j.getByRole('table', { name: 'Parcelas em aberto' }).getByText('118,35')).toBeVisible()
    await j.getByLabel('Senha').fill('1234')
    await capturarTela(page, 'D19', testInfo, { paginaInteira: false })
  })

  test('CX-05 · captura da D19 com crédito do cliente numa venda sem cliente', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    const j = await abrirJanela(page, testInfo, '001477')
    const toque = !!testInfo.project.use.hasTouch
    await marcar(j, 'Seda Zomo King Size Rosa', toque)
    const credito = j.getByRole('radio', { name: 'Crédito do cliente' })
    if (toque) await credito.locator('xpath=ancestor::label').tap()
    else await credito.check()
    const botao = j.getByRole('button', { name: /Confirmar devolução/ })
    if (toque) await botao.tap()
    else await botao.click()
    await expect(j.getByText('Informe um cliente cadastrado')).toBeVisible()
    await capturarTela(page, 'D19-credito', testInfo, { paginaInteira: false })
  })

  test('CX-05 · devolução de venda a prazo: senha do supervisor, abate a parcela e o banco recebe só os itens', async ({ page }, testInfo) => {
    const { autorizar, devolver } = await preparar(page, { pedeSenha: true })
    const j = await abrirJanela(page, testInfo, '001481')
    const toque = !!testInfo.project.use.hasTouch
    await expect(j.getByText('PRAZO em 2x · subtotal 334,00 · desconto 10,00 · pago 324,00')).toBeVisible()
    await expect(j.getByText('Venda a prazo: abate das parcelas em aberto')).toBeVisible()
    await marcar(j, 'Dichavador metal 4 partes 50 mm', toque)
    await expect(j.getByText('Abatido das parcelas')).toBeVisible()
    await expect(j.getByLabel('Quem autoriza')).toHaveValue('u-carla')
    await j.getByLabel('Senha').fill('abc123')
    const botao = j.getByRole('button', { name: /Confirmar devolução/ })
    if (toque) await botao.tap()
    else await botao.click()
    await expect.poll(() => devolver.length).toBe(1)
    expect(autorizar).toEqual([{ p_acao: 'venda.devolucao_autorizar', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Devolução do DAV 001481' }])
    expect(devolver[0]).toEqual({
      p_venda_id: 'v-1481',
      p_itens: [{ venda_item_id: 'i2', quantidade: 1 }],
      p_forma_reembolso: 'dinheiro',
      p_terminal_id: 'term-pnz-01',
      p_token: 'token-1',
      p_uuid_local: expect.any(String), // o banco repete a mesma devolução sem abater de novo
      p_reembolso_esperado: 0, // a tela previu 0,00 ao cliente: o banco recusa se calcular outro
    })
    if (testInfo.project.name === 'celular') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('CX-05 · reembolso no Pix volta pela forma do pagamento', async ({ page }, testInfo) => {
    const { devolver } = await preparar(page)
    const j = await abrirJanela(page, testInfo, '001477')
    const toque = !!testInfo.project.use.hasTouch
    await marcar(j, 'OCB King Size Slim Premium', toque)
    const pix = j.getByRole('radio', { name: 'Pix' })
    if (toque) await pix.locator('xpath=ancestor::label').tap()
    else await pix.check()
    const botao = j.getByRole('button', { name: /Confirmar devolução/ })
    if (toque) await botao.tap()
    else await botao.click()
    await expect.poll(() => devolver.length).toBe(1)
    expect(devolver[0]).toEqual({
      p_venda_id: 'v-1477',
      p_itens: [{ venda_item_id: 'p2', quantidade: 1 }],
      p_forma_reembolso: 'forma',
      p_forma_id: 'f-pix',
      p_terminal_id: 'term-pnz-01',
      p_uuid_local: expect.any(String),
      p_reembolso_esperado: 7.6,
    })
  })

  test('CX-05 · teclado: Esc fecha a janela sem devolver', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const { devolver } = await preparar(page)
    await abrirJanela(page, testInfo, '001481')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(devolver).toHaveLength(0)
  })
})
