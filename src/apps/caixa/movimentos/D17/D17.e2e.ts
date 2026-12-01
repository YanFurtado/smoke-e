// D17 · Cancelar venda finalizada no navegador (Playwright), nos três tamanhos, pela vitrine do caixa: abre pelo
// menu ⋯ do D16 (DAV 001482). As RPCs são simuladas (o e2e não grava no banco).
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'

interface PreviaE2e {
  pode_cancelar: boolean
  bloqueio: string | null
  produtos: { descricao: string; quantidade: number }[]
  sai_do_historico: boolean
  dinheiro_devolver: number
  credito_volta: number
  credito_troca_volta: number
  credito_troca_modo: 'credito_do_cliente' | null
  prazo_cancelado: number
  estornos: { forma: string; tipo: string; valor: number }[]
}

const vitrine = (url = '/caixa/davs') => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(url)}`

const PREVIA: PreviaE2e = {
  pode_cancelar: true,
  bloqueio: null,
  produtos: [
    { descricao: 'Seda Zomo King Size Brown', quantidade: 2 },
    { descricao: 'Papelito Marrom', quantidade: 1 },
    { descricao: 'Essência Zomo Love', quantidade: 4 },
  ],
  sai_do_historico: true,
  dinheiro_devolver: 40,
  credito_volta: 12,
  credito_troca_volta: 0,
  credito_troca_modo: null,
  prazo_cancelado: 0,
  estornos: [{ forma: 'Pix', tipo: 'pix', valor: 43 }],
}

async function preparar(page: Page, previa: PreviaE2e = PREVIA) {
  await fixarHora(page, AGORA, { parado: true })
  await simularRpc(page, 'vendas_emitidas', LISTA)
  await simularRpc(page, 'venda_detalhe', (corpo) => ({ ...detalheExemplo((corpo as { p_venda_id: string }).p_venda_id), total: 95 }))
  await simularRpc(page, 'previa_cancelamento', previa)
  await simularRpc(page, 'autorizadores', [{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  const autorizar = await simularRpc(page, 'autorizar', 'token-1')
  const cancelar = await simularRpc(page, 'cancelar_venda_finalizada', 'canc-1')
  await page.goto(vitrine())
  await expect(page.getByRole('radio', { name: /Todos/ })).toContainText('12', { timeout: 15_000 })
  return { autorizar, cancelar }
}

async function abrirJanela(page: Page, toque: boolean, celular: boolean) {
  const linha = page.getByText('Mariana Albuquerque').first()
  if (toque) await linha.tap()
  else await linha.click()
  const detalhe = page.getByRole('region', { name: 'Detalhe da venda' })
  await expect(detalhe.getByText('DAV 001482')).toBeVisible()
  if (celular) await detalhe.getByRole('button', { name: 'Ações do DAV' }).tap()
  else await page.getByRole('button', { name: 'Ações do DAV 001482' }).click()
  await page.getByRole('menuitem', { name: 'Cancelar cupom' }).click()
  const j = page.getByRole('dialog', { name: 'Cancelar venda DAV 001482' })
  await expect(j.getByText('7 unidades voltam para a frente de loja')).toBeVisible()
  return j
}

test.describe('D17 · Cancelar venda finalizada', () => {
  test('CX-03 · captura da D17 (motivo e o que acontece) e da senha do supervisor', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    const toque = !!testInfo.project.use.hasTouch
    const j = await abrirJanela(page, toque, testInfo.project.name === 'celular')
    await page.getByLabel(/Observação/).fill('Levou só a seda, vai voltar amanhã')
    await capturarTela(page, 'D17', testInfo, { paginaInteira: false })
    await j.getByRole('button', { name: /Cancelar venda/ }).last().click()
    const s = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await expect(s.getByLabel('Quem autoriza')).toHaveValue('u-carla')
    await s.getByLabel('Senha').fill('1234')
    await capturarTela(page, 'D17-senha', testInfo, { paginaInteira: false })
  })

  test('CX-03 · motivo, o que acontece, senha do supervisor e cancelamento pelo banco', async ({ page }, testInfo) => {
    const { autorizar, cancelar } = await preparar(page)
    const j = await abrirJanela(page, !!testInfo.project.use.hasTouch, testInfo.project.name === 'celular')
    const efeitos = j.getByRole('region', { name: 'O que acontece' })
    await expect(efeitos.getByText('A compra sai do histórico do cliente')).toBeVisible()
    await expect(efeitos.getByText('Devolver em dinheiro')).toBeVisible()
    await expect(efeitos.getByText('Crédito do cliente que volta')).toBeVisible()
    await expect(efeitos.getByText('Estornar no Pix')).toBeVisible()
    await j.getByRole('radio', { name: 'Produto com defeito' }).check()
    await j.getByRole('button', { name: /Cancelar venda/ }).last().click()
    expect(cancelar).toHaveLength(0) // a senha vem antes
    const s = page.getByRole('dialog', { name: 'Senha do supervisor' })
    await s.getByLabel('Senha').fill('abc123')
    await s.getByRole('button', { name: /Autorizar/ }).click()
    await expect(page.getByText('DAV 001482 cancelado')).toBeVisible()
    expect(autorizar).toEqual([{ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Cancelar venda DAV 001482 · Produto com defeito' }])
    expect(cancelar).toEqual([{ p_venda_id: 'v-1482', p_motivo: 'produto_defeito', p_token: 'token-1' }])
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
  })

  test('CX-03 · venda com parcela paga: mostra o bloqueio e não deixa cancelar', async ({ page }, testInfo) => {
    const { cancelar } = await preparar(page, { ...PREVIA, pode_cancelar: false, bloqueio: 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber' })
    await fixarHora(page, AGORA, { parado: true })
    const linha = page.getByText('Mariana Albuquerque').first()
    if (testInfo.project.use.hasTouch) await linha.tap()
    else await linha.click()
    const celular = testInfo.project.name === 'celular'
    if (celular) await page.getByRole('region', { name: 'Detalhe da venda' }).getByRole('button', { name: 'Ações do DAV' }).tap()
    else await page.getByRole('button', { name: 'Ações do DAV 001482' }).click()
    await page.getByRole('menuitem', { name: 'Cancelar cupom' }).click()
    const j = page.getByRole('dialog', { name: 'Cancelar venda DAV 001482' })
    await expect(j.getByText('Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber')).toBeVisible()
    await expect(j.getByRole('button', { name: /Cancelar venda/ }).last()).toBeDisabled()
    expect(cancelar).toHaveLength(0)
  })

  test('CX-03 · teclado: Enter no motivo vai para a senha, Esc volta e Esc fecha', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await preparar(page)
    await page.getByText('Mariana Albuquerque').first().click()
    await page.keyboard.press('Shift+F10')
    await page.getByRole('menuitem', { name: 'Cancelar cupom' }).click()
    const j = page.getByRole('dialog', { name: 'Cancelar venda DAV 001482' })
    await expect(j.getByRole('radio', { name: 'Cliente desistiu' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Senha do supervisor' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Cancelar venda DAV 001482' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
