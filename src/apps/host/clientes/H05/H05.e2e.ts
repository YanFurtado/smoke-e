// CL-04 e CL-05 · H05 Editar cliente no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade, sessão
// falsa. Leituras e gravações são simuladas com os dados do desenho; nada vai ao banco.
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { FichaCliente } from '@/lib/rpc'
import { AGORA_EXEMPLO, FICHA_MARIANA, FICHA_SEM_DIVIDA, ID_MARIANA, MOVIMENTOS_EXEMPLO, PARCELAS_EXEMPLO } from './exemplo'

const VITRINE = '/src/apps/host/clientes/H05/vitrine/index.html'

async function abrir(page: Page, ficha: FichaCliente = FICHA_MARIANA, url = `/host/clientes/${ID_MARIANA}`) {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'ficha_cliente', ficha)
  await simularRpc(page, 'creditos_cliente', MOVIMENTOS_EXEMPLO)
  await simularRpc(page, 'parcelas_cliente', PARCELAS_EXEMPLO)
  const salvar = await simularRpc(page, 'salvar_cliente', ID_MARIANA)
  const ajuste = await simularRpc(page, 'ajustar_credito_cliente', 'mov-1')
  const limite = await simularRpc(page, 'alterar_limite_prazo', null)
  const exclusao = await simularRpc(page, 'excluir_cliente', 'excl-1')
  await page.goto(`${VITRINE}?url=${encodeURIComponent(url)}`)
  if (!url.endsWith('/novo')) await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Mariana Albuquerque')
  return { salvar, ajuste, limite, exclusao }
}

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())
const salvarBotao = (page: Page, testInfo: TestInfo) => page.getByRole('button', { name: testInfo.project.name === 'celular' ? 'Salvar' : 'Salvar alterações', exact: true })

test('CL-04 · captura da H05', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await expect(page.getByRole('region', { name: 'Crédito do cliente' })).toContainText('R$ 42,00')
  await expect(page.getByRole('table', { name: 'Parcelas' }).or(page.getByRole('list', { name: 'Parcelas' }))).toBeVisible()
  await capturarTela(page, 'H05', testInfo)
})

test('CL-04 · cadastro preenchido, crédito e venda a prazo do banco, celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  await expect(page.getByLabel('CPF ou CNPJ')).toHaveValue('123.456.789-09')
  await expect(page.getByLabel('Telefone ou WhatsApp')).toHaveValue('(87) 98841-2207')
  const credito = page.getByRole('region', { name: 'Crédito do cliente' })
  await expect(credito).toContainText('Sobra de troca')
  await expect(credito).toContainText('Ajuste no HOST')
  const prazo = page.getByRole('region', { name: 'Venda a prazo' })
  await expect(prazo).toContainText('R$ 500,00')
  await expect(prazo).toContainText('R$ 286,00')
  await expect(prazo).toContainText('DAV 004433')
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('CL-04 · e-mail inválido aparece no campo e não grava', async ({ page }, testInfo) => {
  const { salvar } = await abrir(page)
  await page.getByLabel('E-mail').fill('mariana@')
  await expect(page.getByText('Alterações não salvas')).toBeVisible()
  await tocar(salvarBotao(page, testInfo), testInfo)
  await expect(page.getByText('E-mail inválido')).toBeVisible()
  expect(salvar).toHaveLength(0)
})

test('CL-04 · salvar manda p_id e p_dados e volta à lista no cliente', async ({ page }, testInfo) => {
  const { salvar } = await abrir(page)
  await page.getByLabel('Cidade', { exact: true }).fill('Juazeiro')
  await tocar(salvarBotao(page, testInfo), testInfo)
  await expect(page.getByRole('heading', { name: 'Lista de clientes' })).toBeVisible()
  expect(salvar).toHaveLength(1)
  expect(salvar[0]).toMatchObject({ p_id: ID_MARIANA, p_dados: { nome: 'Mariana Albuquerque', documento: '12345678909', nascimento: '1994-11-27', cidade: 'Juazeiro', sempre_vip: true, bloqueado: false } })
  await expect(page.getByTestId('endereco')).toHaveText(`/host/clientes?c=${ID_MARIANA}`)
})

test('CL-04 · cliente novo abre em branco, com BA e "Salvar cliente"', async ({ page }, testInfo) => {
  const { salvar } = await abrir(page, FICHA_MARIANA, '/host/clientes/novo')
  await expect(page.getByRole('heading', { name: 'Novo cliente', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Estado')).toHaveValue('BA')
  await expect(page.getByRole('region', { name: 'Crédito do cliente' })).toHaveCount(0)
  await page.getByLabel('Nome', { exact: true }).fill('Bruno Cavalcanti')
  await page.getByLabel('Telefone ou WhatsApp').fill('87981230000')
  await tocar(page.getByRole('button', { name: 'Salvar cliente', exact: true }), testInfo)
  await expect(page.getByRole('heading', { name: 'Lista de clientes' })).toBeVisible()
  expect(salvar[0]).toMatchObject({ p_id: null, p_dados: { nome: 'Bruno Cavalcanti', telefone: '87981230000' } })
})

test('CL-04 · "Descartar alterações?": Cancelar com alteração pergunta; continuar editando mantém; descartar sai', async ({ page }, testInfo) => {
  await abrir(page)
  await page.getByLabel('Cidade', { exact: true }).fill('Outra cidade')
  await tocar(page.getByRole('button', { name: 'Cancelar', exact: true }), testInfo)
  const j = page.getByRole('dialog', { name: 'Confirmar' })
  await expect(j).toContainText('Descartar alterações?')
  await tocar(j.getByRole('button', { name: /Continuar editando/ }), testInfo)
  await expect(j).toBeHidden()
  await expect(page.getByLabel('Cidade', { exact: true })).toHaveValue('Outra cidade')
  await tocar(page.getByRole('button', { name: 'Cancelar', exact: true }), testInfo)
  await tocar(j.getByRole('button', { name: /Descartar/ }), testInfo)
  await expect(page.getByRole('heading', { name: 'Lista de clientes' })).toBeVisible()
})

test('CL-04 · Esc volta; com alteração pergunta antes (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByLabel('Cidade', { exact: true }).fill('Outra cidade')
  await page.keyboard.press('Escape')
  const j = page.getByRole('dialog', { name: 'Confirmar' })
  await expect(j).toContainText('Descartar alterações?')
  await page.keyboard.press('Escape') // Esc na pergunta = continuar editando
  await expect(j).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Editar cliente', level: 1 })).toBeVisible()
})

test('CL-05 · Ajustar crédito: motivo obrigatório, não retira mais que o saldo e grava com o tipo e o valor', async ({ page }, testInfo) => {
  const { ajuste } = await abrir(page)
  await tocar(page.getByRole('button', { name: 'Ajustar crédito' }), testInfo)
  const j = page.getByRole('dialog', { name: 'Ajustar crédito' })
  await tocar(j.getByRole('button', { name: 'Confirmar ajuste' }), testInfo)
  await expect(j.getByText('Informe o motivo')).toBeVisible()
  await tocar(j.getByRole('radio', { name: 'Retirar' }), testInfo)
  await j.getByLabel('Valor (R$)').fill('50')
  await j.getByLabel('Motivo').fill('Correção')
  await tocar(j.getByRole('button', { name: 'Confirmar ajuste' }), testInfo)
  await expect(j.getByText(/Não dá para retirar mais do que o saldo/)).toBeVisible()
  expect(ajuste).toHaveLength(0)
  await j.getByLabel('Valor (R$)').fill('10')
  await tocar(j.getByRole('button', { name: 'Confirmar ajuste' }), testInfo)
  await expect(j).toBeHidden()
  expect(ajuste).toEqual([{ p_cliente_id: ID_MARIANA, p_tipo: 'retirar', p_valor: 10, p_motivo: 'Correção' }])
})

test('CL-04 · Alterar limite e bloqueio manda limite e bloqueio ao banco', async ({ page }, testInfo) => {
  const { limite } = await abrir(page)
  await tocar(page.getByRole('button', { name: 'Alterar limite e bloqueio' }), testInfo)
  const j = page.getByRole('dialog', { name: 'Alterar limite e bloqueio' })
  await expect(j.getByLabel('Limite a prazo (R$)')).toHaveValue('500')
  await j.getByLabel('Limite a prazo (R$)').fill('900')
  await tocar(j.getByRole('switch', { name: /Bloquear vendas a prazo/ }), testInfo)
  await tocar(j.getByRole('button', { name: 'Salvar', exact: true }), testInfo)
  await expect(j).toBeHidden()
  expect(limite).toEqual([{ p_cliente_id: ID_MARIANA, p_limite: 900, p_bloqueado: true }])
})

test('CL-04 · Excluir cliente: motivo, "Não, manter cadastro" já selecionado, depois "Sim, excluir" e volta à lista', async ({ page }, testInfo) => {
  const { exclusao } = await abrir(page, FICHA_SEM_DIVIDA)
  await tocar(page.getByRole('button', { name: 'Excluir cliente' }), testInfo)
  const j = page.getByRole('dialog', { name: 'Excluir cliente' })
  await tocar(j.getByRole('radio', { name: 'Cadastro duplicado' }), testInfo)
  await tocar(j.getByRole('button', { name: 'Continuar' }), testInfo)
  const pergunta = page.getByRole('dialog', { name: 'Confirmar exclusão' })
  await expect(pergunta).toContainText('Deseja mesmo excluir o cadastro de Mariana Albuquerque?')
  await expect(pergunta.getByRole('button', { name: /Não, manter cadastro/ })).toBeFocused()
  await tocar(pergunta.getByRole('button', { name: /Não, manter cadastro/ }), testInfo)
  await expect(pergunta).toBeHidden()
  expect(exclusao).toHaveLength(0)
  await tocar(j.getByRole('button', { name: 'Continuar' }), testInfo)
  await tocar(pergunta.getByRole('button', { name: 'Sim, excluir' }), testInfo)
  await expect(page.getByRole('heading', { name: 'Lista de clientes' })).toBeVisible()
  expect(exclusao).toEqual([{ p_cliente_id: ID_MARIANA, p_motivo: 'cadastro_duplicado' }])
})

test('CL-04 · cliente com parcela em aberto não exclui: aviso e Continuar desligado', async ({ page }, testInfo) => {
  const { exclusao } = await abrir(page)
  await tocar(page.getByRole('button', { name: 'Excluir cliente' }), testInfo)
  const j = page.getByRole('dialog', { name: 'Excluir cliente' })
  await expect(j.getByText('Cliente com parcelas em aberto não pode ser excluído')).toBeVisible()
  await expect(j.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  expect(exclusao).toHaveLength(0)
})
