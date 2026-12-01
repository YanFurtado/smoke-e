// ES-04 · H07 Transferir no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { naVitrine, semRolagemLateral, simularEstoque } from '../_comum/simular'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularEstoque(page)
})

test('ES-04 · captura do H07 (Fundo → Frente com a lista montada)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.goto(naVitrine('/host/estoque/transferir?origem=fundo'))
  await page.getByRole('button', { name: 'Acrescentar Seda Zomo King Size Rosa' }).click()
  await page.getByRole('button', { name: 'Acrescentar OCB King Size Slim Ultimate' }).click()
  await expect(page.getByTestId('h07-total')).toHaveText('2 produtos · 15 un.')
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H07', testInfo)
})

test('ES-04 · O destino precisa, lista e Transferir mudam na hora pela RPC', async ({ page }, testInfo) => {
  const chamadas = await simularRpc(page, 'estoque_transferir', 'transf-1')
  const toque = !!testInfo.project.use.hasTouch
  const clicar = async (l: ReturnType<typeof page.getByRole>) => (toque ? l.tap() : l.click())
  await page.goto(naVitrine('/host/estoque/transferir?origem=fundo'))
  await expect(page.getByTestId('h07-rota')).toContainText('Fundo de loja → Frente de loja')
  await clicar(page.getByRole('switch', { name: /O destino precisa/ }))
  await expect(page.getByRole('button', { name: 'Acrescentar Seda Zomo King Size Brown' })).toBeHidden()
  await clicar(page.getByRole('button', { name: 'Acrescentar Essência Zomo Strong Mint 50 g' }))
  await expect(page.getByLabel('Quantidade de Essência Zomo Strong Mint 50 g')).toHaveValue('11')
  await clicar(page.getByRole('button', { name: /^Transferir/ }).filter({ visible: true }).first())
  const janela = page.getByRole('dialog', { name: 'Confirmar transferência' })
  await expect(janela.getByText('Transferir do Fundo de loja para a Frente de loja?')).toBeVisible()
  if (toque) await janela.getByRole('button', { name: /Transferir/ }).tap()
  else await page.keyboard.press('s')
  await expect(page.getByText(/Transferido: 1 produto, 11 un\./)).toBeVisible()
  expect(chamadas[0]).toMatchObject({ p_loja_id: 'loja-pnz', p_origem: 'fundo', p_destino: 'frente', p_itens: [{ produto_id: 'prod-5510', quantidade: 11 }] })
})

test('ES-04 · Esc com lista pergunta antes de descartar', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await page.goto(naVitrine('/host/estoque/transferir?origem=frente'))
  await expect(page.getByTestId('h07-rota')).toContainText('Frente de loja → Fundo de loja')
  await page.getByRole('button', { name: 'Acrescentar Seda Zomo King Size Brown' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Lista não transferida' })).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByLabel('Quantidade de Seda Zomo King Size Brown')).toBeVisible()
})
