// ES-04 · H10 Transferências no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Leituras e a RPC de desfazer são simuladas aqui; nada vai ao banco da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { naVitrine, respostaJson, semRolagemLateral, simularEstoque } from '../_comum/simular'
import { RESUMO_EXEMPLO, TRANSFERENCIAS_BRUTAS } from './exemplo'

/** Leitura das transferências (tabelas, RLS por loja): devolve o que foi pedido, para conferir o período. */
async function simularTransferencias(page: Page) {
  const pedidos: string[] = []
  await page.route(/\/rest\/v1\/transferencias\?/, (r) => {
    pedidos.push(decodeURIComponent(r.request().url()))
    return r.fulfill(respostaJson(TRANSFERENCIAS_BRUTAS))
  })
  return pedidos
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularEstoque(page)
  await simularRpc(page, 'hoje', '2026-11-30')
  await simularRpc(page, 'transferencias_resumo', RESUMO_EXEMPLO)
})

test('ES-04 · captura do H10 (transferência aberta com um produto marcado)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularTransferencias(page)
  await page.goto(naVitrine('/host/estoque/transferencias'))
  const cab = page.getByRole('button', { name: /TR-000184/ })
  await expect(cab).toBeVisible()
  await cab.click()
  await page.getByRole('checkbox', { name: 'Escolher OCB King Size Slim Ultimate' }).check()
  await expect(page.getByRole('button', { name: /Desfazer selecionados \(1\)/ })).toBeEnabled()
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H10', testInfo)
})

test('ES-04 · captura do H10 (janela Desfazer)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularTransferencias(page)
  await page.goto(naVitrine('/host/estoque/transferencias'))
  await page.getByRole('button', { name: /TR-000184/ }).click()
  await page.getByRole('checkbox', { name: 'Escolher Seda Zomo King Size Rosa' }).check()
  await page.getByRole('button', { name: /Desfazer selecionados/ }).click()
  const janela = page.getByRole('dialog', { name: /^Desfazer (transferência )?TR-000184$/ })
  await janela.getByLabel('Motivo').selectOption('Quantidade errada')
  await janela.getByLabel('Observação').fill('Contagem refeita na frente')
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H10b', testInfo, { paginaInteira: false })
})

test('ES-04 · desfazer pede motivo e a senha do administrador, e relê a lista', async ({ page }, testInfo) => {
  const pedidos = await simularTransferencias(page)
  const chamadas: Record<string, unknown>[] = []
  await page.route(/\/rest\/v1\/rpc\/estoque_desfazer_transferencia$/, async (r) => {
    const cors = { 'access-control-allow-origin': r.request().headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    const corpo = r.request().postDataJSON() as Record<string, unknown>
    chamadas.push(corpo)
    if (!corpo.p_token) {
      return r.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: 'Esta função pede a senha do administrador', hint: 'senha_administrador', details: 'estoque.desfazer_transferencia' } })
    }
    return r.fulfill({ status: 200, headers: cors, json: 1 })
  })
  await simularRpc(page, 'autorizadores', [{ id: 'u-adm', nome: 'Lucas', perfil: 'Administrador' }])
  const autorizar = await simularRpc(page, 'autorizar', '6f1d6a38-5f50-4e1e-9b7e-0d3c1f6f3a11')
  const toque = !!testInfo.project.use.hasTouch
  const clicar = async (l: ReturnType<typeof page.getByRole>) => (toque ? l.tap() : l.click())

  await page.goto(naVitrine('/host/estoque/transferencias'))
  await clicar(page.getByRole('button', { name: /TR-000184/ }))
  await page.getByRole('checkbox', { name: 'Escolher OCB King Size Slim Ultimate' }).check()
  await clicar(page.getByRole('button', { name: /Desfazer selecionados \(1\)/ }))
  const janela = page.getByRole('dialog', { name: /^Desfazer (transferência )?TR-000184$/ })
  await clicar(janela.getByRole('button', { name: 'Desfazer' }))
  await expect(janela.getByText('Escolha o motivo', { exact: true }).last()).toBeVisible()
  await janela.getByLabel('Motivo').selectOption('Quantidade errada')
  await clicar(janela.getByRole('button', { name: 'Desfazer' }))

  const senha = page.getByRole('dialog', { name: 'Senha do administrador' })
  await expect(senha).toBeVisible()
  await senha.getByLabel(/Senha/).fill('9999')
  await clicar(senha.getByRole('button', { name: /Autorizar/ }))

  await expect(page.getByText(/TR-000184: 1 item desfeito/)).toBeVisible()
  expect(chamadas).toHaveLength(2)
  expect(chamadas[0]).toMatchObject({ p_transferencia_id: 't-184', p_item_ids: ['i-2'], p_motivo: 'Quantidade errada' })
  expect(chamadas[1]).toMatchObject({ p_item_ids: ['i-2'], p_token: '6f1d6a38-5f50-4e1e-9b7e-0d3c1f6f3a11' })
  expect(autorizar[0]).toMatchObject({ p_acao: 'estoque.desfazer_transferencia', p_autorizador_id: 'u-adm', p_senha: '9999' })
  expect(pedidos.length).toBeGreaterThanOrEqual(2) // leu de novo depois de desfazer
})

test('ES-04 · data futura na URL não chega ao banco e o calendário não deixa avançar', async ({ page }, testInfo) => {
  const pedidos = await simularTransferencias(page)
  await page.goto(naVitrine('/host/estoque/transferencias?de=2026-11-20&ate=2026-12-05'))
  await expect(page.getByRole('button', { name: /TR-000184/ })).toBeVisible()
  expect(pedidos.length).toBeGreaterThan(0)
  for (const p of pedidos) {
    expect(p).toContain('criado_em=lt.2026-12-01T00:00:00-03:00')
    expect(p).not.toContain('2026-12-06')
  }
  await expect(page.getByTestId('h10-ate')).toContainText('30/11/2026')
  const toque = !!testInfo.project.use.hasTouch
  await (toque ? page.getByTestId('h10-de').tap() : page.getByTestId('h10-de').click())
  const cal = page.getByRole('dialog', { name: 'Escolher período' })
  await expect(cal.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
  await expect(cal.getByRole('button', { name: /^27 de novembro, com transferência/ })).toBeVisible()
  expect(await semRolagemLateral(page)).toBe(true)
})

test('ES-04 · Romaneio abre com o total do que foi transferido e o desfeito à parte', async ({ page }, testInfo) => {
  await simularTransferencias(page)
  await page.goto(naVitrine('/host/estoque/transferencias'))
  const toque = !!testInfo.project.use.hasTouch
  await (toque ? page.getByRole('button', { name: /TR-000184/ }).tap() : page.getByRole('button', { name: /TR-000184/ }).click())
  await (toque ? page.getByRole('button', { name: 'Romaneio' }).tap() : page.getByRole('button', { name: 'Romaneio' }).click())
  const folha = page.getByRole('dialog', { name: 'Romaneio' }).getByTestId('h10-romaneio')
  await expect(folha).toContainText('Romaneio de transferência TR-000184')
  await expect(folha).toContainText('Total transferido: 2 produtos · 24 un. · R$ 98,40 a custo')
  await expect(folha).toContainText('Desfeito (não conta no total): 6 un.')
})

test('ES-04 · Esc volta para o estoque', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await simularTransferencias(page)
  await page.goto(naVitrine('/host/estoque/transferencias'))
  await expect(page.getByRole('button', { name: /TR-000184/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('h10')).toBeHidden()
})
