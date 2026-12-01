// RT-02 · H18 Configurações no navegador (390, 1180, 1440), pela vitrine (fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { Locator, Page } from '@playwright/test'

const VITRINE = '/src/apps/host/sistema/H18/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Razão social')).toHaveValue('Smoke House Tabacaria Ltda')
}

const tocar = (toque: boolean) => (l: Locator) => (toque ? l.tap() : l.click())
const estado = (page: Page) =>
  page.evaluate(() => (window as unknown as { fonteH18: { dados: { empresa: Record<string, unknown>; config: Record<string, unknown> } } }).fonteH18.dados)

test('RT-02 · captura da H18', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H18', testInfo)
})

test('RT-02 · um só Salvar alterações grava Empresa e Regras do caixa', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await page.getByLabel('Fundo de troco sugerido').fill('200,00')
  await tocar(toque)(page.getByRole('switch', { name: 'Importar o DAV no NFC-e ao finalizar' }))
  await page.getByLabel('Inscrição estadual').fill('123456789')
  await tocar(toque)(page.getByRole('button', { name: 'Salvar alterações' }).last())
  await expect(page.getByText('Alterações salvas')).toBeVisible()
  const d = await estado(page)
  expect(d.config.fundo_troco_sugerido).toBe(200)
  expect(d.config.importar_dav_ao_finalizar).toBe(true)
  expect(d.empresa.ie).toBe('123456789')
})

test('RT-02 · CNPJ com dígito errado: erro dentro da seção Empresa e nada gravado', async ({ page }, testInfo) => {
  await abrir(page)
  await page.getByLabel('CNPJ').fill('11222333000180')
  await tocar(!!testInfo.project.use.hasTouch)(page.getByRole('button', { name: 'Salvar alterações' }).last())
  await expect(page.getByRole('region', { name: 'Empresa' }).getByText('CNPJ inválido')).toBeVisible()
  expect((await estado(page)).empresa.cnpj).toBeNull()
})

test('RT-02 · Imprimir teste usa a impressora digitada', async ({ page }, testInfo) => {
  await abrir(page)
  await page.getByRole('textbox', { name: 'Impressora do cupom' }).fill('rede:192.168.0.50')
  await tocar(!!testInfo.project.use.hasTouch)(page.getByRole('button', { name: 'Imprimir teste na impressora do cupom' }))
  await expect(page.getByText('Página de teste enviada para a impressora do cupom')).toBeVisible()
})

test('RT-02 · Fazer backup avisa enquanto a função do servidor não existe', async ({ page }, testInfo) => {
  await abrir(page)
  await tocar(!!testInfo.project.use.hasTouch)(page.getByRole('button', { name: 'Fazer backup' }))
  await expect(page.getByText('O backup ainda não pode ser gerado')).toBeVisible()
})

test('RT-02 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-02 · Ctrl+S salva (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByLabel('Desconto máximo sem senha').fill('8')
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Alterações salvas')).toBeVisible()
  expect((await estado(page)).config.desconto_max_sem_senha).toBe(8)
})
