// RT-01 · H03 Caixas no navegador (390, 1180, 1440), pela vitrine (moldura real do HOST, fonte e impressão em memória).
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const VITRINE = '/src/apps/host/inicio/H03/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-24T17:42:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Caixas', level: 1 })).toBeVisible()
  await expect(page.getByText('Terminal 02').first()).toBeVisible()
}

async function abrirAna(page: Page, testInfo: TestInfo, busca = '') {
  await abrir(page, busca)
  await tocar(page.getByRole('option', { name: /Terminal 02 · Ana/ }).or(page.getByRole('row', { name: /Ana/ })), testInfo)
  await expect(page.getByRole('region', { name: 'Conferência do caixa' })).toContainText('Caixa de Ana · aberto às 08:02 · 24/11/2026')
}

test('RT-01 · captura da H03', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  await expect(page.getByText('Divergência em Dinheiro · −R$ 10,00')).toBeVisible()
  await expect(page.getByText('Soma igual ao relatório Vendas por período')).toBeVisible()
  await capturarTela(page, 'H03', testInfo)
})

test('RT-01 · celular sem rolagem lateral', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-01 · conferência por forma: sistema, informado e diferença', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  const tabela = page.getByRole('table', { name: 'Conferência por forma de pagamento' })
  const dinheiro = tabela.getByRole('row', { name: /Dinheiro \(gaveta\)/ })
  await expect(dinheiro).toContainText('412,00')
  await expect(dinheiro).toContainText('402,00')
  await expect(dinheiro).toContainText('−10,00')
  await expect(tabela.getByRole('row', { name: /^Pix/ })).toContainText('318,40')
  await expect(tabela.getByRole('row', { name: /Total recebido/ })).toContainText('962,30')
})

test('RT-01 · fechamento cego: esperado, informado e diferença do banco, e o total conferido', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo, '?cego=1')
  const tabela = page.getByRole('table', { name: 'Conferência por forma de pagamento' })
  await expect(tabela.getByRole('row', { name: /Dinheiro \(gaveta\)/ })).toContainText('−10,00')
  await expect(tabela.getByRole('row', { name: /^Pix/ })).toContainText('−0,30')
  const total = tabela.getByRole('row', { name: /Total conferido/ })
  await expect(total).toContainText('962,30')
  await expect(total).toContainText('952,00')
  await expect(total).toContainText('−10,30')
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-01 · captura da H03 com fechamento cego', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirAna(page, testInfo, '?cego=1')
  await expect(page.getByRole('row', { name: /Total conferido/ })).toBeVisible()
  await capturarTela(page, 'H03-cego', testInfo)
})

test('RT-01 · caixa fechado antes da 1020: "—" no esperado, na diferença e no total, nunca zero nem NaN', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo, '?cego=antigo')
  const regiao = page.getByRole('region', { name: 'Conferência do caixa' })
  const tabela = page.getByRole('table', { name: 'Conferência por forma de pagamento' })
  await expect(tabela.getByRole('row', { name: /^Dinheiro/ })).toContainText('402,00')
  await expect(tabela.getByRole('row', { name: /Total conferido/ })).toContainText('—')
  await expect(regiao).not.toContainText(/NaN|undefined|null|Infinity/)
})

test('RT-01 · total do dia bate com Vendas por período; quando não bate, avisa', async ({ page }) => {
  await abrir(page)
  await expect(page.getByText('3.482,50').first()).toBeVisible()
  await expect(page.getByText('Soma igual ao relatório Vendas por período')).toBeVisible()
  await page.goto(`${VITRINE}?totalRelatorio=4133.55`)
  await expect(page.getByText('A soma não bate com o relatório Vendas por período')).toBeVisible()
  await expect(page.getByText(/Relatório R\$\s4\.133,55 · diferença −R\$\s651,05/)).toBeVisible()
})

test('RT-01 · dia anterior nunca aparece como Aberto', async ({ page }) => {
  await abrir(page, '?ontemAberto=1')
  await page.getByLabel('Dia dos caixas').fill('2026-11-23')
  await expect(page.getByText('Sem fechamento').first()).toBeVisible()
  await expect(page.getByText('Aberto', { exact: true })).toHaveCount(0)
})

test('RT-01 · comprovante abre direto a impressão, sem prévia na tela', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  await tocar(page.getByRole('button', { name: 'Comprovante' }), testInfo)
  await expect.poll(() => page.evaluate(() => (window as unknown as { impressao: { trabalhos: unknown[] } }).impressao.trabalhos.length)).toBe(1)
  const texto = await page.evaluate(() =>
    new TextDecoder('latin1').decode((window as unknown as { impressao: { trabalhos: { bytes: Uint8Array }[] } }).impressao.trabalhos[0].bytes),
  )
  expect(texto).toContain('FECHAMENTO DE CAIXA')
  expect(texto).toContain('Dinheiro contado')
  expect(texto).toContain('402,00')
  await expect(page.getByLabel('Comprovante de fechamento')).toHaveCount(0)
})

test('RT-01 · desfazer divergência no mesmo dia: o caixa volta ao valor do sistema', async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  await tocar(page.getByRole('button', { name: 'Desfazer divergência' }), testInfo)
  const janela = page.getByRole('dialog', { name: 'Desfazer divergência' })
  await expect(janela).toContainText('A divergência em Dinheiro (−R$ 10,00), lançada por Ana às 13:08, deixa de valer')
  await janela.getByLabel('Motivo (opcional)').fill('Contagem conferida de novo')
  await tocar(janela.getByRole('button', { name: 'Desfazer divergência' }), testInfo)
  await expect(page.getByText('Divergência em Dinheiro desfeita')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Desfazer divergência' })).toHaveCount(0)
  const dinheiro = page.getByRole('table', { name: 'Conferência por forma de pagamento' }).getByRole('row', { name: /^Dinheiro/ })
  await expect(dinheiro).toContainText('412,00')
  await expect(dinheiro).not.toContainText('402,00')
})

test('RT-01 · Esc fecha a janela de desfazer (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrirAna(page, testInfo)
  await page.getByRole('button', { name: 'Desfazer divergência' }).click()
  await expect(page.getByRole('dialog', { name: 'Desfazer divergência' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-01 · captura da janela Desfazer divergência', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrirAna(page, testInfo)
  await tocar(page.getByRole('button', { name: 'Desfazer divergência' }), testInfo)
  await expect(page.getByRole('dialog', { name: 'Desfazer divergência' })).toBeVisible()
  await capturarTela(page, 'H03-desfazer', testInfo, { paginaInteira: false })
})
