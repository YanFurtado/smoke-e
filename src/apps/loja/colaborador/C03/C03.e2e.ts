import type { Page } from '@playwright/test'
import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'
import { PEDIDO_SEM_DONO, PEDIDOS_EXEMPLO, pedidoExemplo } from '../_comum/exemplos'
import { prepararColaborador } from '../_comum/preparar-e2e'

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const cartao = (page: Page, codigo: string) => page.locator(`[data-pedido="${codigo}"]`)

test.describe('C03 · Pedidos', () => {
  test('C03 · lista em andamento, abre o pedido e não rola para os lados', async ({ page }) => {
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/pedidos')
    await expect(cartao(page, 'PNZ-1048')).toBeVisible()
    await expect(page.getByRole('button', { name: /Em andamento/ })).toHaveAttribute('aria-pressed', 'true')
    await cartao(page, 'PNZ-1048').getByRole('button', { name: /^PNZ-1048/ }).click()
    await expect(cartao(page, 'PNZ-1048').getByText('4× Seda Raw KS Slim Organic Hemp')).toBeVisible()
    await expect(cartao(page, 'PNZ-1048').getByText('R$ 10,60 · prevista')).toBeVisible()
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0)
  })

  test('C03 · confirmar pedido manda o passo para o banco com a sessão', async ({ page }) => {
    const rpc = await prepararColaborador(page)
    await page.goto('/loja/colaborador/pedidos')
    await cartao(page, 'PNZ-1048').getByRole('button', { name: /^PNZ-1048/ }).click()
    await cartao(page, 'PNZ-1048').getByRole('button', { name: 'Confirmar pedido' }).click()
    await expect.poll(() => rpc.avancar.length).toBe(1)
    expect(rpc.avancar[0]).toEqual({ p_sessao: '5f0c2c9e-0000-4000-8000-0000000000a1', p_pedido_id: PEDIDOS_EXEMPLO[0].id, p_situacao: 'confirmado' })
    await expect(page.getByText('PNZ-1048: Confirmado')).toBeVisible()
  })

  test('C03 · concluir só vai para o banco no segundo toque', async ({ page }) => {
    const pronto = pedidoExemplo({ codigo: 'PNZ-1050', cliente: 'Bruno Lima', total: 30, situacao: 'pronto', criado: '2026-11-25T12:00:00-03:00' })
    const rpc = await prepararColaborador(page, { pedidos: [pronto] })
    await page.goto('/loja/colaborador/pedidos')
    await cartao(page, 'PNZ-1050').getByRole('button', { name: /^PNZ-1050/ }).click()
    await cartao(page, 'PNZ-1050').getByRole('button', { name: 'Concluir pedido' }).click()
    await expect(cartao(page, 'PNZ-1050').getByText(/baixa o estoque da Frente/)).toBeVisible()
    expect(rpc.avancar).toHaveLength(0)
    await cartao(page, 'PNZ-1050').getByRole('button', { name: 'Confirmar: concluir pedido' }).click()
    await expect.poll(() => rpc.avancar.length).toBe(1)
    expect(rpc.avancar[0]).toMatchObject({ p_situacao: 'concluido' })
  })

  test('C03 · sem atendente: assumir o pedido da loja', async ({ page }) => {
    const rpc = await prepararColaborador(page, { semDono: [PEDIDO_SEM_DONO] })
    await page.goto('/loja/colaborador/pedidos?filtro=sem')
    await cartao(page, 'PNZ-1049').getByRole('button', { name: /^PNZ-1049/ }).click()
    await cartao(page, 'PNZ-1049').getByRole('button', { name: 'Assumir este pedido' }).click()
    await expect.poll(() => rpc.assumir.length).toBe(1)
    expect(rpc.assumir[0]).toMatchObject({ p_pedido_id: PEDIDO_SEM_DONO.id })
  })

  test('C03 · teclado no computador: Tab chega ao pedido e Enter abre', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/pedidos')
    const cabecalho = cartao(page, 'PNZ-1048').getByRole('button', { name: /^PNZ-1048/ })
    await cabecalho.focus()
    await page.keyboard.press('Enter')
    await expect(cabecalho).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Enter')
    await expect(cabecalho).toHaveAttribute('aria-expanded', 'false')
  })

  test('C03 · toque no tablet e no celular abre o pedido', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/pedidos')
    await cartao(page, 'PNZ-1047').getByRole('button', { name: /^PNZ-1047/ }).tap()
    await expect(cartao(page, 'PNZ-1047').getByText('Areia Branca')).toBeVisible()
  })

  test('C03 · captura com o primeiro pedido aberto', { tag: '@captura' }, async ({ page }, testInfo) => {
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/pedidos?pedido=PNZ-1048')
    await expect(cartao(page, 'PNZ-1048').getByText('4× Seda Raw KS Slim Organic Hemp')).toBeVisible()
    await expect(cartao(page, 'PNZ-1048').getByText('R$ 10,60 · prevista')).toBeVisible()
    await page.waitForTimeout(2700) // o destaque amarelo do pedido aberto pelo link some
    await capturarTela(page, 'C03', testInfo)
  })
})
