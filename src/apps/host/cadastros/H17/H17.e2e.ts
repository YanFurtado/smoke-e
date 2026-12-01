// RT-03 · H17 Formas de pagamento no navegador (390, 1180, 1440), pela vitrine (fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { Locator, Page } from '@playwright/test'

const VITRINE = '/src/apps/host/cadastros/H17/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Formas de pagamento', level: 1 })).toBeVisible()
  await expect(page.getByText('Crédito parcelado').first()).toBeVisible()
}

const tocar = (toque: boolean) => (l: Locator) => (toque ? l.tap() : l.click())

async function novaForma(page: Page, toque: boolean) {
  await tocar(toque)(page.getByRole('button', { name: 'Adicionar' }))
  const j = page.getByRole('dialog', { name: 'Nova forma de pagamento' })
  await j.getByLabel('Nome no caixa').fill('Crédito Terminal 02')
  await j.getByLabel('Maquininha ou conta').selectOption('nova')
  await j.getByLabel('Nome da maquininha').fill('Maquininha Terminal 02')
  await j.getByLabel('Taxa').fill('3,49')
  return j
}

test('RT-03 · captura da H17', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const j = await novaForma(page, toque)
  await tocar(toque)(j.getByRole('button', { name: /Salvar/ }))
  await expect(page.getByText('Crédito Terminal 02 adicionada')).toBeVisible()
  await tocar(toque)(page.getByRole('button', { name: 'Fechar' }))
  await capturarTela(page, 'H17', testInfo)
})

test('RT-03 · captura da Nova forma de pagamento', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await novaForma(page, !!testInfo.project.use.hasTouch)
  await capturarTela(page, 'H17-nova', testInfo, { paginaInteira: false })
})

test('RT-03 · nova forma entra na lista com "Nova" (Enter salva no computador)', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const j = await novaForma(page, toque)
  await expect(j.getByRole('radio', { name: 'Crédito' })).toBeChecked()
  await expect(j.getByRole('switch', { name: 'Permite parcelar' })).toHaveAttribute('aria-checked', 'true')
  await expect(j.getByLabel('Recebe em')).toHaveValue('30')
  if (toque) await j.getByRole('button', { name: /Salvar/ }).tap()
  else await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Nova').first()).toBeVisible()
})

test('RT-03 · validações: nome, maquininha em Crédito e taxa até 30%', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('button', { name: 'Adicionar' }))
  const j = page.getByRole('dialog', { name: 'Nova forma de pagamento' })
  await j.getByLabel('Taxa').fill('31')
  await tocar(toque)(j.getByRole('button', { name: /Salvar/ }))
  await expect(j.getByText('Informe o nome no caixa')).toBeVisible()
  await expect(j.getByText('Crédito, Débito e PIX pedem a maquininha ou a conta')).toBeVisible()
  await expect(j.getByText('Taxa numérica entre 0 e 30%')).toBeVisible()
})

test('RT-03 · Esc fecha a janela (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-03 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-03 · Ativa esconde a forma do caixa (tablet e computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'no celular a chave fica na janela')
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('switch', { name: 'Mostrar PIX no caixa' }))
  await expect(page.getByText('PIX não aparece mais no caixa')).toBeVisible()
  const ativa = await page.evaluate(() => (window as unknown as { fonteH17: { estado: { formas: { id: string; ativa: boolean }[] } } }).fonteH17.estado.formas.find((f) => f.id === 'fp-pix')!.ativa)
  expect(ativa).toBe(false)
})
