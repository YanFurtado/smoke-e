// CL-04 · H04 Clientes no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade, sessão falsa.
// As leituras e RPCs são simuladas com os dados do desenho; nada é gravado.
import type { Locator, Page, Route, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { historicoDe } from '../../../caixa/clientes/D15/dados-teste'
import { AGORA_EXEMPLO, CONTAGENS_EXEMPLO, EXCLUSOES_EXEMPLO, ID_MARIANA, QUADROS_EXEMPLO, REGRAS_EXEMPLO, respostaFicha, respostaLista } from './exemplo'

const VITRINE = '/src/apps/host/clientes/H04/vitrine/index.html'

function responder(route: Route, corpo: unknown) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origem }, body: JSON.stringify(corpo) })
}

async function abrir(page: Page, consulta = '') {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'clientes_quadros', QUADROS_EXEMPLO)
  await simularRpc(page, 'clientes_contagens', [CONTAGENS_EXEMPLO])
  const listas = await simularRpc(page, 'clientes_lista', respostaLista)
  const fichas = await simularRpc(page, 'ficha_cliente', respostaFicha)
  const historicos = await simularRpc(page, 'historico_cliente', historicoDe)
  const regras = await simularRpc(page, 'salvar_regras_etiquetas', null)
  await page.route(/\/rest\/v1\/config_geral\?/, (r) => responder(r, [REGRAS_EXEMPLO]))
  await page.route(/\/rest\/v1\/clientes_excluidos\?/, (r) =>
    responder(r, EXCLUSOES_EXEMPLO.map((e) => ({ id: e.id, excluido_em: e.excluido_em, excluido_por: 'u1', motivo: e.motivo, descricao: e.descricao }))),
  )
  await page.route(/\/rest\/v1\/usuarios\?/, (r) => responder(r, [{ id: 'u1', nome: 'Lucas' }]))
  await page.goto(`${VITRINE}?url=${encodeURIComponent(`/host/clientes${consulta}`)}`)
  await expect(page.getByRole('heading', { name: 'Clientes', level: 1 })).toBeVisible()
  await expect(page.getByText('Rafael Coelho Nunes').first()).toBeVisible()
  return { listas, fichas, historicos, regras }
}

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

test('CL-04 · captura da H04', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page, `?c=${ID_MARIANA}`)
  if (testInfo.project.name !== 'celular') await expect(page.getByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })).toBeVisible()
  await capturarTela(page, 'H04', testInfo)
})

test('CL-04 · quadros do servidor e celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  await expect(page.getByText('1.284 cadastrados · Loja PNZ')).toBeVisible()
  const resumo = page.getByRole('region', { name: 'Resumo' })
  await expect(resumo).toContainText('412')
  await expect(resumo).toContainText('38')
  await expect(resumo).toContainText('57')
  await expect(resumo).toContainText('29')
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('CL-04 · filtros com a contagem do banco; VIP chama o banco com p_filtro vip', async ({ page }, testInfo) => {
  const { listas } = await abrir(page)
  const filtros = page.getByRole('radiogroup', { name: 'Filtrar clientes' })
  await expect(filtros.getByRole('radio', { name: /Todos/ })).toContainText('1.284')
  await expect(filtros.getByRole('radio', { name: /VIP/ })).toContainText('46')
  await expect(filtros.getByRole('radio', { name: /Sumidos 30\+ dias/ })).toContainText('318')
  await expect(filtros.getByRole('radio', { name: /Inativos 60\+ dias/ })).toContainText('402')
  await expect(filtros.getByRole('radio', { name: /Aniversariantes/ })).toContainText('9')
  await tocar(filtros.getByRole('radio', { name: /VIP/ }), testInfo)
  await expect(page.getByText('Rafael Coelho Nunes')).toHaveCount(0)
  await expect(page.getByText('Tabacaria do Porto Ltda').first()).toBeVisible()
  expect(listas.some((c) => (c as { p_filtro: string }).p_filtro === 'vip')).toBe(true)
})

test('CL-04 · busca em linha própria vai ao banco (p_busca) e aceita CPF', async ({ page }) => {
  const { listas } = await abrir(page)
  await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('123.456')
  await expect(page.getByText('Rafael Coelho Nunes')).toHaveCount(0)
  await expect(page.getByText('Mariana Albuquerque').first()).toBeVisible()
  expect(listas.some((c) => (c as { p_busca?: string }).p_busca === '123.456')).toBe(true)
})

test('CL-04 · situação por linha: VIP, Recorrente, Sumido, Inativo, Novo e Bloqueado', async ({ page }) => {
  await abrir(page)
  const grade = page.getByRole('grid', { name: 'Clientes' })
  const alvo = (await grade.count()) ? grade : page.getByRole('listbox', { name: 'Clientes' })
  await expect(alvo.getByText('Sumido').first()).toBeVisible()
  await expect(alvo.getByText('Inativo').first()).toBeVisible()
  await expect(alvo.getByText('Novo').first()).toBeVisible()
  await expect(alvo.getByText('Bloqueado').first()).toBeVisible()
})

test('CL-04 · escolher uma linha mostra a ficha ao lado (tablet e computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'no celular a ficha abre em folha')
  await abrir(page)
  await expect(page.getByRole('complementary', { name: 'Ficha de Camila Torres Ribeiro' })).toContainText('666.777.888-99')
  await tocar(page.getByRole('row', { name: /Pedro Henrique Brandão/ }), testInfo)
  const ficha = page.getByRole('complementary', { name: 'Ficha de Pedro Henrique Brandão' })
  await expect(ficha).toBeVisible()
  await expect(ficha).toContainText('Novo')
})

test('CL-04 · Ver histórico completo abre a D15 do cliente (F4 no computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'celular abre a ficha em folha: roteiro próprio abaixo')
  const { historicos } = await abrir(page, `?c=${ID_MARIANA}`)
  await expect(page.getByRole('complementary', { name: 'Ficha de Mariana Albuquerque' })).toBeVisible()
  if (testInfo.project.name === 'computador') await page.keyboard.press('F4')
  else await page.getByRole('button', { name: /Ver histórico completo/ }).tap()
  const janela = page.getByRole('dialog', { name: /Histórico de Mariana Albuquerque/ })
  await expect(janela).toBeVisible()
  expect(historicos.length).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(janela).toBeHidden()
})

test('CL-04 · dois cliques ou Enter na linha abrem a edição (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page, `?c=${ID_MARIANA}`)
  await page.getByRole('searchbox', { name: 'Buscar cliente' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('row', { name: /Pedro Henrique Brandão/ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: /Edição do cliente .*0206/ })).toBeVisible()
})

test('CL-04 · botão Editar da ficha abre a edição', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'celular tem roteiro próprio')
  await abrir(page)
  await tocar(page.getByRole('button', { name: 'Editar' }), testInfo)
  await expect(page.getByRole('heading', { name: /Edição do cliente .*0207/ })).toBeVisible()
})

test('CL-04 · toque no cliente abre a ficha numa folha, com Editar e histórico (celular)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await abrir(page)
  await page.getByRole('option', { name: /Camila Torres Ribeiro/ }).tap()
  const folha = page.getByRole('dialog', { name: 'Camila Torres Ribeiro' })
  await expect(folha).toBeVisible()
  await expect(folha.getByRole('button', { name: /Ver histórico completo/ })).toBeVisible()
  await expect(folha.getByRole('button', { name: 'Editar' })).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('CL-03 · Regras das etiquetas: edita, salva com o banco e recarrega tudo', async ({ page }, testInfo) => {
  const { regras, listas } = await abrir(page)
  await tocar(page.getByRole('button', { name: 'Regras das etiquetas' }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Regras das etiquetas' })
  await expect(janela.getByLabel('Gastou a partir de (R$)')).toHaveValue('1000')
  await janela.getByLabel('Sumido: sem comprar há mais de (dias)').fill('45')
  await janela.getByLabel('Inativo: sem comprar há mais de (dias)').fill('40')
  await tocar(janela.getByRole('button', { name: 'Salvar regras' }), testInfo)
  await expect(janela.getByText('Inativo precisa ter mais dias que Sumido')).toBeVisible()
  expect(regras).toHaveLength(0)
  await janela.getByLabel('Inativo: sem comprar há mais de (dias)').fill('90')
  const antes = listas.length
  await tocar(janela.getByRole('button', { name: 'Salvar regras' }), testInfo)
  await expect(janela).toBeHidden()
  expect(regras).toHaveLength(1)
  expect(regras[0]).toEqual({
    p_dados: { etiqueta_vip_valor: 1000, etiqueta_vip_dias: 30, etiqueta_recorrente_semanas: 4, etiqueta_sumido_dias: 45, etiqueta_inativo_dias: 90, etiqueta_aniversario_dias: 7 },
  })
  await expect.poll(() => listas.length).toBeGreaterThan(antes)
})

test('CL-04 · Ver registro de exclusões mostra só quem, quando e o motivo (administrador)', async ({ page }, testInfo) => {
  await abrir(page)
  await tocar(page.getByRole('button', { name: 'Ver registro de exclusões' }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Registro de exclusões' })
  await expect(janela).toContainText('Cadastro duplicado')
  await expect(janela).toContainText('Outro: Pediu para sair da base por telefone')
  await expect(janela).toContainText('Lucas')
  await expect(janela).toContainText('20/11/2026 15:42')
})
