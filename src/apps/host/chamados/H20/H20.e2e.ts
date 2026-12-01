// RT-05 · H20 Chamados no navegador (390, 1180, 1440), pela vitrine (fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { Locator, Page } from '@playwright/test'

const VITRINE = '/src/apps/host/chamados/H20/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Chamados', level: 1 })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Abertos/ })).toBeVisible()
}

const tocar = (toque: boolean) => (l: Locator) => (toque ? l.tap() : l.click())
const estado = (page: Page) => page.evaluate(() => (window as unknown as { fonteH20: { abertosLista: { id: string; situacao: string; titulo: string; para: string }[]; concluidosLista: unknown[] } }).fonteH20)

test('RT-05 · captura da H20 (Abertos)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H20', testInfo)
})

test('RT-05 · captura da H20 (Concluídos)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await page.getByRole('tab', { name: /Concluídos/ }).click()
  await expect(page.getByText('Concluídos no período')).toBeVisible()
  await capturarTela(page, 'H20-concluidos', testInfo)
})

test('RT-05 · abrir um chamado, responder e concluir', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('button', { name: /Divergência de R\$ 12,00/ }))
  const area = testInfo.project.name === 'computador' ? page.getByRole('complementary', { name: 'Detalhe do chamado' }) : page.getByRole('dialog', { name: 'Chamado' })
  await expect(area.getByText('Divergência de R$ 12,00 no caixa de Ana ontem', { exact: true }).first()).toBeVisible()
  await area.getByLabel('Responder').fill('Conferido com a Ana')
  await tocar(toque)(area.getByRole('button', { name: 'Concluir' }))
  await expect(page.getByText('Chamado concluído')).toBeVisible()
  const f = await estado(page)
  expect(f.abertosLista).toHaveLength(4)
  expect(f.concluidosLista).toHaveLength(13)
})

test('RT-05 · novo chamado do operador só vai para supervisor', async ({ page }, testInfo) => {
  await abrir(page, '?perfil=operador_caixa')
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('button', { name: 'Novo chamado' }))
  const j = page.getByRole('dialog', { name: 'Novo chamado' })
  await expect(j.getByLabel('Para').locator('option', { hasText: 'Carla' })).toHaveCount(1)
  await expect(j.getByLabel('Para').locator('option', { hasText: 'Marcos' })).toHaveCount(0)
  await j.getByLabel('Para').selectOption({ label: 'Carla · Supervisor de caixa' })
  await j.getByLabel('Categoria').selectOption('Caixa')
  await j.getByLabel('Assunto').fill('Fundo de troco curto')
  await tocar(toque)(j.getByRole('button', { name: 'Abrir chamado' }))
  await expect(page.getByText('Chamado aberto')).toBeVisible()
  const f = await estado(page)
  expect(f.abertosLista.at(-1)).toMatchObject({ titulo: 'Fundo de troco curto', para: 'Carla' })
})

test('RT-05 · quadro e lista no tablet e computador', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'celular', 'celular só tem a lista agrupada')
  await abrir(page)
  await expect(page.getByRole('region', { name: 'Aberto' })).toBeVisible()
  await page.getByRole('radio', { name: 'Lista' }).click()
  await expect(page.getByRole('grid', { name: 'Chamados abertos' })).toBeVisible()
  await page.getByRole('radio', { name: 'Quadro' }).click()
  await expect(page.getByRole('region', { name: 'Em andamento' })).toBeVisible()
})

test('RT-05 · Concluídos: paginação e relatório', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await page.getByRole('tab', { name: /Concluídos/ }).click()
  await tocar(toque)(page.getByRole('button', { name: 'Próxima página' }))
  await expect(page.getByText('2 de 2')).toBeVisible()
  await tocar(toque)(page.getByRole('button', { name: 'Relatório' }))
  const j = page.getByRole('dialog', { name: 'Relatório de chamados concluídos' })
  await expect(j.frameLocator('iframe').getByRole('heading', { name: 'Chamados concluídos' })).toBeVisible()
  await expect(j.getByRole('button', { name: 'Imprimir' })).toBeVisible()
})

test('RT-05 · Esc fecha o Novo chamado (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('button', { name: 'Novo chamado' }).click()
  await expect(page.getByRole('dialog', { name: 'Novo chamado' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-05 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})
