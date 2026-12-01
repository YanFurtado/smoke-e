// ES-02 · H08 Cadastro de produto no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Abre pela vitrine (sessão falsa). Leituras e RPCs respondidas aqui; nada é gravado no banco da VPS.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { CADASTROS_EXEMPLO, PRECOS_EXEMPLO, PRODUTO_EXEMPLO } from './exemplo'

const VITRINE = '/src/apps/host/estoque/H08/vitrine/index.html'
const naVitrine = (rota: string, extra = '') => `${VITRINE}?url=${encodeURIComponent(rota)}${extra}`

function responder(route: Route, corpo: unknown) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origem }, body: JSON.stringify(corpo) })
}

async function simularBanco(page: Page) {
  const c = CADASTROS_EXEMPLO
  await page.route(/\/rest\/v1\/categorias/, (r) => responder(r, c.categorias.map((x) => ({ ...x, ativa: true }))))
  await page.route(/\/rest\/v1\/marcas/, (r) => responder(r, c.marcas))
  await page.route(/\/rest\/v1\/fornecedores/, (r) => responder(r, c.fornecedores.map((f) => ({ id: f.id, razao_social: f.nome }))))
  await page.route(/\/rest\/v1\/tabelas_rtc/, (r) =>
    responder(r, [...c.cst.map((x) => ({ tabela: 'cst', ...x })), ...c.cclass.map((x) => ({ tabela: 'cclass_trib', ...x }))]),
  )
  await page.route(/\/rest\/v1\/historico_preco/, (r) => responder(r, PRECOS_EXEMPLO.map((p) => ({ criado_em: p.criado_em, de: p.de, para: p.para, usuario: { nome: p.usuario } }))))
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'produto_detalhe', PRODUTO_EXEMPLO)
  await simularRpc(page, 'gerar_codigo_barras', '2000000012346')
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularBanco(page)
})

async function semRolagemLateral(page: Page) {
  const larguras = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(larguras.doc).toBeLessThanOrEqual(larguras.janela)
}

test('ES-02 · captura do H08 (edição do produto da prévia)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.goto(naVitrine(`/host/estoque/produtos/${PRODUTO_EXEMPLO.id}?local=frente`))
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
  await expect(page.getByText('Nota 001.245 · Lucas')).toBeVisible()
  await semRolagemLateral(page)
  await capturarTela(page, 'H08', testInfo)
})

test('ES-02 · edição: margem recalcula a venda e salvar manda o produto sem estoque inicial', async ({ page }, testInfo) => {
  const chamadas = await simularRpc(page, 'salvar_produto', PRODUTO_EXEMPLO.id)
  await page.goto(naVitrine(`/host/estoque/produtos/${PRODUTO_EXEMPLO.id}`))
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
  await page.getByLabel('Margem', { exact: true }).fill('50')
  await expect(page.getByLabel('Preço de venda', { exact: true })).toHaveValue('15,40')
  await expect(page.getByTestId('h08-markup')).toHaveText('100,0%')
  const toque = !!testInfo.project.use.hasTouch
  if (toque) await page.getByRole('button', { name: 'Salvar', exact: true }).filter({ visible: true }).first().tap()
  else await page.keyboard.press('Enter')
  await expect(page.getByText('Alterações salvas')).toBeVisible()
  const corpo = chamadas[0] as { p_id: string; p_dados: Record<string, unknown>; p_loja_id: string }
  expect(corpo.p_id).toBe(PRODUTO_EXEMPLO.id)
  expect(corpo.p_loja_id).toBe('loja-pnz')
  expect(corpo.p_dados).toMatchObject({ preco_venda: 15.4, custo: 7.7, minimo_frente: 10, minimo_fundo: 24 })
  expect(corpo.p_dados).not.toHaveProperty('estoque_inicial')
})

test('ES-02 · novo: Gerar código, categoria preenche o fiscal, estoque inicial no Fundo', async ({ page }, testInfo) => {
  const chamadas = await simularRpc(page, 'salvar_produto', 'prod-novo')
  await page.goto(naVitrine('/host/estoque/produtos/novo?local=fundo'))
  await expect(page.getByRole('heading', { name: 'Novo produto' })).toBeVisible()
  await expect(page.getByText('Estoque · Fundo de loja')).toBeVisible()
  await page.getByLabel('Descrição', { exact: true }).fill('Cigarro Exemplo Maço')
  const toque = !!testInfo.project.use.hasTouch
  const gerar = page.getByRole('button', { name: 'Gerar' })
  if (toque) await gerar.tap()
  else await gerar.click()
  await expect(page.getByLabel('Código de barras', { exact: true })).toHaveValue('2000000012346')
  await page.getByLabel('Categoria', { exact: true }).selectOption('cat-cigarros')
  await expect(page.getByLabel('NCM', { exact: true })).toHaveValue('2402.20.00')
  await expect(page.getByLabel('CEST', { exact: true })).toHaveValue('04.001.00')
  await expect(page.getByRole('combobox', { name: 'CFOP' })).toHaveValue('5405')
  await expect(page.getByLabel('CSOSN', { exact: true })).toHaveValue('500')
  await expect(page.getByTestId('h08-aviso-p5')).toHaveText('Regra fiscal provisória · aguarda contador')
  await page.getByLabel('Custo', { exact: true }).fill('9,80')
  await page.getByLabel('Preço de venda', { exact: true }).fill('14.00')
  await expect(page.getByLabel('Margem', { exact: true })).toHaveValue('30,0')
  await page.getByLabel('Estoque inicial', { exact: true }).fill('20')
  await expect(page.getByLabel('Local do estoque inicial', { exact: true })).toHaveValue('fundo')
  const salvar = page.getByRole('button', { name: 'Salvar', exact: true }).filter({ visible: true }).first()
  if (toque) await salvar.tap()
  else await salvar.click()
  await expect.poll(() => chamadas.length).toBe(1)
  const corpo = chamadas[0] as { p_id: string | null; p_dados: Record<string, unknown> }
  expect(corpo.p_id).toBeNull()
  expect(corpo.p_dados).toMatchObject({
    descricao: 'Cigarro Exemplo Maço',
    codigo_barras: '2000000012346',
    categoria_id: 'cat-cigarros',
    ncm: '24022000',
    cest: '0400100',
    cfop: '5405',
    csosn: '500',
    custo: 9.8,
    preco_venda: 14,
    estoque_inicial: 20,
    local_inicial: 'fundo',
  })
  // depois de salvar abre o produto gravado (edição)
  await expect(page.getByText('Produto cadastrado')).toBeVisible()
})

test('ES-02 · Esc com alteração pergunta "Descartar alterações?" e Continuar editando mantém', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await page.goto(naVitrine(`/host/estoque/produtos/${PRODUTO_EXEMPLO.id}`))
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
  await page.getByLabel('Referência', { exact: true }).fill('CP11-NOVA')
  await page.keyboard.press('Escape')
  const janela = page.getByRole('dialog', { name: 'Alterações não salvas' })
  await expect(janela).toBeVisible()
  await expect(janela.getByText('Descartar alterações?')).toBeVisible()
  await page.keyboard.press('n')
  await expect(janela).toBeHidden()
  await expect(page.getByLabel('Referência', { exact: true })).toHaveValue('CP11-NOVA')
})

test('ES-02 · dígito verificador errado fica vermelho e não chama o banco', async ({ page }, testInfo) => {
  const chamadas = await simularRpc(page, 'salvar_produto', PRODUTO_EXEMPLO.id)
  await page.goto(naVitrine(`/host/estoque/produtos/${PRODUTO_EXEMPLO.id}`))
  await expect(page.getByRole('heading', { name: 'Isqueiro Clipper Largo Estampado' })).toBeVisible()
  await page.getByLabel('Código de barras', { exact: true }).fill('7891234100017')
  const salvar = page.getByRole('button', { name: 'Salvar', exact: true }).filter({ visible: true }).first()
  if (testInfo.project.use.hasTouch) await salvar.tap()
  else await salvar.click()
  await expect(page.getByText('Dígito verificador não confere')).toBeVisible()
  expect(chamadas).toHaveLength(0)
})
