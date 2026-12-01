// FI-01 · H13 Contas a receber no navegador (390, 1180, 1440), pela vitrine: moldura do HOST de verdade,
// sessão falsa. As leituras do banco são simuladas com os dados do desenho; nada é gravado.
import type { Locator, Page, TestInfo } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { AGORA_EXEMPLO, QUADROS_EXEMPLO, respostaLista } from './exemplo'

const VITRINE = '/src/apps/host/financeiro/H13/vitrine/index.html'

async function abrir(page: Page) {
  await fixarHora(page, AGORA_EXEMPLO, { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'contas_receber_quadros', QUADROS_EXEMPLO)
  const listas = await simularRpc(page, 'contas_receber_lista', respostaLista)
  await page.goto(VITRINE)
  await expect(page.getByRole('heading', { name: 'Contas a receber', level: 1 })).toBeVisible()
  await expect(page.getByText('Rafael Coelho Nunes')).toBeVisible()
  return listas
}

const tocar = (l: Locator, t: TestInfo) => (t.project.use.hasTouch ? l.tap() : l.click())

test('FI-01 · captura da H13', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H13', testInfo)
})

test('FI-01 · quadros do servidor, data de hoje do servidor e celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  await expect(page.getByText('Clientes a prazo · Loja PNZ · hoje, 24/11/2026')).toBeVisible()
  const resumo = page.getByRole('region', { name: 'Resumo' })
  await expect(resumo).toContainText('R$ 8.426,30')
  await expect(resumo).toContainText('R$ 1.912,40')
  await expect(resumo).toContainText('R$ 1.164,80')
  await expect(resumo).toContainText('R$ 5.380,15')
  await expect(resumo).toContainText('3 clientes') // com parcela vencida
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('FI-01 · filtros com a contagem do banco; Em atraso mostra só quem tem vencido', async ({ page }, testInfo) => {
  const chamadas = await abrir(page)
  const filtros = page.getByRole('radiogroup', { name: 'Filtrar clientes' })
  await expect(filtros.getByRole('radio', { name: /Todos/ })).toContainText('10')
  await expect(filtros.getByRole('radio', { name: /Em atraso/ })).toContainText('3')
  await expect(filtros.getByRole('radio', { name: /Vence esta semana/ })).toContainText('5')
  await expect(filtros.getByRole('radio', { name: /Bloqueados/ })).toContainText('2')
  expect(chamadas.map((c) => (c as { p_filtro: string }).p_filtro).sort()).toEqual(expect.arrayContaining(['bloqueados', 'em_atraso', 'todos', 'vence_semana']))
  await tocar(filtros.getByRole('radio', { name: /Em atraso/ }), testInfo)
  await expect(page.getByText('Mariana Albuquerque')).toHaveCount(0)
  await expect(page.getByText('Tabacaria do Porto Ltda')).toBeVisible()
})

test('FI-01 · busca por CPF vai ao banco e filtra a lista', async ({ page }) => {
  const chamadas = await abrir(page)
  await page.getByRole('searchbox', { name: 'Buscar cliente' }).fill('222.333')
  await expect(page.getByText('Mariana Albuquerque')).toBeVisible()
  await expect(page.getByText('Rafael Coelho Nunes')).toHaveCount(0)
  expect(chamadas.some((c) => (c as { p_busca?: string }).p_busca === '222.333')).toBe(true)
})

test('FI-01 · ↓ escolhe e Enter abre a ficha do cliente (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('searchbox', { name: 'Buscar cliente' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('row', { name: /Pedro Henrique Brandão/ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: /Ficha do cliente .*000000000106/ })).toBeVisible()
})

test('FI-01 · toque no cliente abre a ficha (celular)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await abrir(page)
  await page.getByRole('option', { name: /Mariana Albuquerque/ }).tap()
  await expect(page.getByRole('heading', { name: /Ficha do cliente .*0102/ })).toBeVisible()
})
