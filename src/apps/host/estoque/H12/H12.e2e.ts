// ES-06 · H12 Importar XML de compra no navegador de verdade (390, 1180, 1440), por cima da lista do estoque.
// Leituras e RPCs simuladas aqui; nada vai ao banco da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { naVitrine, semRolagemLateral, simularEstoque } from '../_comum/simular'
import { NOTA_EXEMPLO, XML_EXEMPLO } from './exemplo'

const URL_H12 = '/host/estoque/importar'
const ARQUIVO = { name: 'NFe26111123456789000110550010000012451000012458.xml', mimeType: 'text/xml', buffer: Buffer.from(XML_EXEMPLO) }

async function preparar(page: Page, nota = NOTA_EXEMPLO) {
  await simularEstoque(page)
  await simularRpc(page, 'hoje', '2026-11-30')
  return await simularRpc(page, 'ler_xml_compra', nota)
}

async function abrirNota(page: Page) {
  await page.goto(naVitrine(URL_H12))
  await page.getByTestId('h12-arquivo').setInputFiles(ARQUIVO)
  await expect(page.getByTestId('h12-nota')).toContainText('Distribuidora Sertão Tabacaria Ltda')
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

test('ES-06 · captura do H12 (nota lida com item sem ligação e item fracionado)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await preparar(page)
  await abrirNota(page)
  await expect(page.getByRole('list', { name: 'Itens da nota' }).getByRole('listitem')).toHaveCount(7)
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H12', testInfo, { paginaInteira: false })
})

test('ES-06 · captura do H12 (escolher o arquivo)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await preparar(page)
  await page.goto(naVitrine(URL_H12))
  await expect(page.getByText('Arraste o arquivo XML da NF-e para cá')).toBeVisible()
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H12-arquivo', testInfo, { paginaInteira: false })
})

test('ES-06 · decide os itens e dá entrada: uma chamada só, com Fundo, itens e vencimento', async ({ page }, testInfo) => {
  await preparar(page)
  await simularRpc(page, 'buscar_produtos', [
    { id: 'prod-9', descricao: 'Seda Zomo Slim KS Preta', codigo_formatado: '009001', codigo_barras: '', categoria: 'Sedas', frente: 3, fundo: 10, unidade: 'UN', marca: 'Zomo' },
  ])
  const entradas = await simularRpc(page, 'importar_xml_compra', 'nota-1')
  const toque = !!testInfo.project.use.hasTouch
  const clicar = async (l: ReturnType<typeof page.getByRole>) => (toque ? l.tap() : l.click())
  await abrirNota(page)
  const dar = page.getByRole('button', { name: /Dar entrada/ })
  await expect(dar).toBeDisabled()
  await clicar(page.getByRole('button', { name: 'Deixar o item 07 de fora' }))
  await clicar(page.getByRole('button', { name: 'Escolher produto do item 06' }))
  const janela = page.getByRole('dialog', { name: 'Escolher produto' })
  await janela.getByRole('searchbox', { name: 'Buscar produto' }).fill('slim preta')
  await clicar(janela.getByRole('button', { name: /Seda Zomo Slim KS Preta/ }))
  await expect(dar).toBeEnabled()
  await clicar(dar)
  await expect(page.getByTestId('h12-concluido')).toContainText('Nota 001.245 importada')
  expect(entradas).toHaveLength(1)
  expect(entradas[0]).toMatchObject({
    p_loja_id: 'loja-pnz',
    p_destino: 'fundo',
    p_vencimento: '2026-12-18',
    p_itens: [
      { n_item: 1, produto_id: 'prod-6264' },
      { n_item: 2, produto_id: 'prod-6265' },
      { n_item: 3, produto_id: 'prod-5510' },
      { n_item: 4, produto_id: 'prod-5514' },
      { n_item: 5, produto_id: 'prod-7001' },
      { n_item: 6, produto_id: 'prod-9' },
      { n_item: 7, produto_id: null },
    ],
  })
  expect(String((entradas[0] as { p_xml: string }).p_xml)).toContain('<nNF>1245</nNF>')
  expect(await semRolagemLateral(page)).toBe(true)
})

test('ES-06 · nota que já foi importada não deixa dar entrada', async ({ page }) => {
  await preparar(page, { ...NOTA_EXEMPLO, ja_importada: true })
  await abrirNota(page)
  await expect(page.getByText('Esta nota já foi importada')).toBeVisible()
  await expect(page.getByRole('button', { name: /Dar entrada/ })).toBeDisabled()
})

test('ES-06 · Esc com a nota lida pergunta antes de descartar', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await preparar(page)
  await abrirNota(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Importação não concluída' })).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByTestId('h12-nota')).toBeVisible()
})

test('ES-06 · produto cadastrado pela nota vai fora do site e a conclusão avisa dos dados fiscais pendentes', async ({ page }, testInfo) => {
  await preparar(page)
  const salvos = await simularRpc(page, 'salvar_produto', 'prod-novo')
  await simularRpc(page, 'importar_xml_compra', 'nota-1')
  const toque = !!testInfo.project.use.hasTouch
  const clicar = async (l: ReturnType<typeof page.getByRole>) => (toque ? l.tap() : l.click())
  await abrirNota(page)
  await clicar(page.getByRole('button', { name: 'Deixar o item 07 de fora' }))
  await clicar(page.getByRole('button', { name: 'Cadastrar novo para o item 06' }))
  const janela = page.getByRole('dialog', { name: 'Cadastrar produto novo' })
  await janela.getByLabel('Preço de venda').fill('6,90')
  await clicar(janela.getByRole('button', { name: 'Cadastrar' }))
  await expect(janela).toBeHidden()
  expect(salvos[0]).toMatchObject({ p_loja_id: 'loja-pnz', p_dados: { descricao: 'Seda zomo slim ks preta', custo: 2.9, preco_venda: 6.9, visivel_site: false } })
  await clicar(page.getByRole('button', { name: /Dar entrada/ }))
  await expect(page.getByTestId('h12-concluido')).toContainText('1 produto novo está com os dados fiscais pendentes')
  await expect(page.getByRole('button', { name: 'Completar o cadastro de Seda zomo slim ks preta' })).toBeVisible()
  expect(await semRolagemLateral(page)).toBe(true)
})
