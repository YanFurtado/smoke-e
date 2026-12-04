// O05 · Pedido aberto dos donos, no navegador de verdade (390, 1180, 1440). Banco simulado (prepararDonos);
// a gravação (atualizar_pedido) também: o banco da VPS nunca recebe escrita.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '@testes/e2e/utilitarios/teste'
import { prepararDonos } from '../_comum/preparar-e2e'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

async function abrir(page: Page, id = 'p-1001', busca = '') {
  await page.goto(`/loja/donos/pedidos/${id}${busca}`)
  await expect(page.getByRole('dialog', { name: /Pedido (PNZ|LEM)-/ })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Total', { exact: true })).toBeVisible()
}

const tocar = async (page: Page, nome: string | RegExp, toque: boolean, escopo = page.getByRole('dialog').last()) => {
  const alvo = escopo.getByRole('button', { name: nome })
  if (toque) await alvo.tap()
  else await alvo.click()
}

test('O05 · captura do pedido aberto', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  await expect(page.getByRole('link', { name: 'Falar com o cliente' })).toBeVisible()
  await capturarTela(page, 'O05', testInfo, { paginaInteira: false })
})

test('O05 · captura do pedido de entrega concluído', { tag: '@captura' }, async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page, 'p-1028')
  await capturarTela(page, 'O05-entrega', testInfo, { paginaInteira: false })
})

test('O05 · celular sem rolagem lateral', async ({ page }) => {
  await prepararDonos(page)
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('O05 · Esc fecha e volta para a lista com o mesmo filtro (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await prepararDonos(page)
  await abrir(page, 'p-1001', '?loja=pnz')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/loja\/donos\/pedidos\?loja=pnz$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Pedidos' })).toBeVisible()
})

test('O05 · Fechar volta para a lista (toque no tablet e no celular)', async ({ page }, testInfo) => {
  await prepararDonos(page)
  await abrir(page)
  const fechar = page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).last()
  if (testInfo.project.use.hasTouch) await fechar.tap()
  else await fechar.click()
  await expect(page).toHaveURL(/\/loja\/donos\/pedidos$/)
})

test('O05 · confirmar o pedido grava pela RPC e mostra a próxima etapa', async ({ page }, testInfo) => {
  const { atualizar } = (await prepararDonos(page)) as { atualizar: unknown[] }
  await abrir(page)
  await tocar(page, 'Confirmar pedido', !!testInfo.project.use.hasTouch)
  await expect(page.getByRole('button', { name: 'Marcar como separado' })).toBeVisible()
  expect(atualizar).toEqual([{ p_pedido_id: 'p-1001', p_situacao: 'confirmado' }])
})

test('O05 · concluir pergunta antes e só grava no "Sim, concluir" (S no teclado)', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { atualizar, pedidosTrocados } = (await prepararDonos(page)) as { atualizar: unknown[]; pedidosTrocados: Map<string, string> }
  pedidosTrocados.set('p-1001', 'pronto')
  await abrir(page)
  await tocar(page, 'Concluir pedido', toque)
  const confirmar = page.getByRole('dialog', { name: 'Concluir pedido' })
  await expect(confirmar).toBeVisible()
  await expect(confirmar).toContainText('Baixa o estoque da Frente')
  await capturarTela(page, 'O05-concluir', testInfo, { paginaInteira: false })
  expect(atualizar).toEqual([])
  if (toque) await confirmar.getByRole('button', { name: /Sim, concluir/ }).tap()
  else await page.keyboard.press('s')
  await expect(page.getByText(/Concluído .*O estoque da Frente já foi baixado/)).toBeVisible()
  expect(atualizar).toEqual([{ p_pedido_id: 'p-1001', p_situacao: 'concluido' }])
})

test('O05 · cancelar pergunta antes e manda o motivo', async ({ page }, testInfo) => {
  const toque = !!testInfo.project.use.hasTouch
  const { atualizar } = (await prepararDonos(page)) as { atualizar: unknown[] }
  await abrir(page)
  await tocar(page, 'Cancelar pedido', toque)
  const confirmar = page.getByRole('dialog', { name: 'Cancelar pedido' })
  await confirmar.getByLabel(/Motivo/).fill('cliente desistiu')
  if (toque) await confirmar.getByRole('button', { name: /Sim, cancelar/ }).tap()
  else await confirmar.getByRole('button', { name: /Sim, cancelar/ }).click()
  await expect(page.getByText('Pedido cancelado. A reserva do estoque da Frente foi solta.')).toBeVisible()
  expect(atualizar).toEqual([{ p_pedido_id: 'p-1001', p_situacao: 'cancelado', p_motivo: 'cliente desistiu' }])
})

test('O05 · sem login vai para o O01', async ({ page }) => {
  await prepararDonos(page, { logado: false })
  await page.goto('/loja/donos/pedidos/p-1001')
  await expect(page.getByRole('heading', { level: 1, name: 'Painel dos donos' })).toBeVisible()
})
