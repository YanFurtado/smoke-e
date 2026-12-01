// ES-05 · H11 Rastrear produto no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Leituras simuladas aqui; nada vai ao banco da VPS.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { naVitrine, semRolagemLateral, simularEstoque } from '../_comum/simular'
import { HOJE_EXEMPLO, MOVIMENTOS_EXEMPLO, PRODUTO_RASTREIO_EXEMPLO } from './exemplo'

const URL_H11 = '/host/estoque/rastrear?produto=prod-7702&local=frente'

async function simularRastreio(page: Page, produto = PRODUTO_RASTREIO_EXEMPLO) {
  await simularEstoque(page)
  await simularRpc(page, 'hoje', HOJE_EXEMPLO)
  await simularRpc(page, 'produto_detalhe', produto)
  return await simularRpc(page, 'rastrear_produto', MOVIMENTOS_EXEMPLO)
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-24T10:20:00-03:00', { parado: true })
})

test('ES-05 · captura do H11 (Frente e Fundo)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularRastreio(page)
  await page.goto(naVitrine(URL_H11))
  await expect(page.getByTestId('h11-produto')).toHaveText('Piteira de vidro Squadafum 6 mm')
  await expect(page.getByRole('list', { name: 'Movimentos do produto' }).getByRole('listitem')).toHaveCount(16)
  await expect(page.getByTestId('h11-conferencia')).toContainText('A soma dos movimentos bate com o saldo atual')
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H11', testInfo)
})

test('ES-05 · captura do H11 (só o Fundo de loja, saldo do fundo na transferência)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularRastreio(page)
  await page.goto(naVitrine(`${URL_H11}&filtro=fundo`))
  const lista = page.getByRole('list', { name: 'Movimentos do produto' }).getByRole('listitem')
  await expect(lista).toHaveCount(7)
  expect(await semRolagemLateral(page)).toBe(true)
  await capturarTela(page, 'H11-fundo', testInfo)
})

test('ES-05 · pede o período do cadastro até hoje e filtra pelo banco ao mudar as datas', async ({ page }, testInfo) => {
  const chamadas = await simularRastreio(page)
  const toque = !!testInfo.project.use.hasTouch
  await page.goto(naVitrine(URL_H11))
  await expect(page.getByRole('list', { name: 'Movimentos do produto' })).toBeVisible()
  expect(chamadas[0]).toMatchObject({ p_loja_id: 'loja-pnz', p_produto_id: 'prod-7702', p_de: '2026-11-03', p_ate: '2026-11-24' })
  await (toque ? page.getByTestId('h11-de').tap() : page.getByTestId('h11-de').click())
  const cal = page.getByRole('dialog', { name: 'Escolher período' })
  await expect(cal.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
  await expect(cal.getByRole('button', { name: /^25 de novembro/ })).toBeDisabled()
  await (toque ? cal.getByRole('button', { name: /^10 de novembro/ }).tap() : cal.getByRole('button', { name: /^10 de novembro/ }).click())
  await (toque ? cal.getByRole('button', { name: /^20 de novembro/ }).tap() : cal.getByRole('button', { name: /^20 de novembro/ }).click())
  await expect.poll(() => chamadas.at(-1)).toMatchObject({ p_de: '2026-11-10', p_ate: '2026-11-20' })
  expect(await semRolagemLateral(page)).toBe(true)
})

test('ES-05 · saldo que não fecha com os movimentos aparece como aviso', async ({ page }) => {
  await simularRastreio(page, { ...PRODUTO_RASTREIO_EXEMPLO, frente: 16 })
  await page.goto(naVitrine(URL_H11))
  await expect(page.getByTestId('h11-conferencia')).toContainText('Não bate: O último movimento deixa 15, mas o saldo atual é 16')
})

test('ES-05 · Esc volta para o cadastro do produto', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await simularRastreio(page)
  await page.goto(naVitrine(URL_H11))
  await expect(page.getByTestId('h11-produto')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('h11')).toBeHidden()
})
