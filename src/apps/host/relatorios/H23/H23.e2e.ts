// RL-02 · H23 Relatórios no navegador (390, 1180, 1440), pela vitrine (moldura do HOST de verdade,
// sessão falsa). As leituras do banco são simuladas com os dados de exemplo; nada é gravado.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { OPERADORES_EXEMPLO, respostaRpcDoExemplo } from '../_motor/definicoes/vendas-por-periodo.exemplo'

const VITRINE = '/src/apps/host/relatorios/H23/vitrine/index.html'
const naVitrine = (rota = '/host/relatorios', extra = '') => `${VITRINE}?url=${encodeURIComponent(rota)}${extra}`

async function simularBanco(page: Page) {
  await fixarHora(page, '2026-11-24T14:40:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
  const chamadas = await simularRpc(page, 'relatorio', (corpo) => {
    const c = corpo as { p_de: string; p_ate: string; p_operador_id?: string }
    return respostaRpcDoExemplo({ inicio: c.p_de, fim: c.p_ate, operadorId: c.p_operador_id ?? null })
  })
  await page.route('**/rest/v1/usuarios?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OPERADORES_EXEMPLO) }))
  await page.route('**/rest/v1/lojas?**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ nome_fantasia: 'Smoke House Tabacaria', cnpj: null }]) }),
  )
  return chamadas
}

test('RL-02 · relatórios por categoria; os em preparação não abrem', async ({ page }) => {
  await simularBanco(page)
  await page.goto(naVitrine())
  await expect(page.getByRole('heading', { name: 'Relatórios', level: 1 })).toBeVisible()
  for (const cat of ['Vendas', 'Caixa', 'Produtos e estoque', 'Clientes', 'Financeiro']) await expect(page.getByRole('region', { name: cat })).toBeVisible()
  await expect(page.getByRole('button', { name: /^DRE/ })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Vendas por período/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('De')).toHaveValue('01/11/2026')
  await expect(page.getByLabel('Até')).toHaveValue('24/11/2026')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('RL-02 · busca filtra a lista', async ({ page }) => {
  await simularBanco(page)
  await page.goto(naVitrine())
  await page.getByRole('searchbox', { name: 'Buscar relatório' }).fill('custo')
  await expect(page.getByRole('button', { name: /^Histórico de custo/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Vendas por período/ })).toHaveCount(0)
})

test('RL-02 · Pré-visualizar abre a H24 com o período e o operador; Esc volta com os filtros', async ({ page }, testInfo) => {
  const chamadas = await simularBanco(page)
  await page.goto(naVitrine())
  await expect(page.getByLabel('De')).toHaveValue('01/11/2026')
  await page.getByLabel('Operador').selectOption({ label: 'Ana' })
  await page.getByRole('button', { name: /Pré-visualizar/ }).click()
  await expect(page.getByTestId('indicador-pagina')).toContainText('1 de')
  await expect(page.getByText(testInfo.project.name === 'celular' ? '01/11 a 24/11/2026 · Ana' : '01/11/2026 a 24/11/2026 · Operador: Ana').first()).toBeVisible()
  expect(chamadas[0]).toMatchObject({ p_codigo: 'vendas_periodo', p_de: '2026-11-01', p_ate: '2026-11-24', p_operador_id: OPERADORES_EXEMPLO[0].id })
  if (testInfo.project.name === 'computador') await page.keyboard.press('Escape')
  else await page.getByRole('button', { name: 'Fechar' }).tap()
  await expect(page.getByRole('heading', { name: 'Relatórios', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Operador')).toHaveValue(OPERADORES_EXEMPLO[0].id)
})

test('RL-02 · data futura é recusada antes de abrir', async ({ page }) => {
  await simularBanco(page)
  await page.goto(naVitrine())
  await expect(page.getByLabel('De')).toHaveValue('01/11/2026')
  await page.getByLabel('Até').fill('25112026')
  await page.getByRole('button', { name: /Pré-visualizar/ }).click()
  await expect(page.getByText('Data futura')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Relatórios', level: 1 })).toBeVisible()
})

test('RL-02 · teclado: setas escolhem o relatório e Enter abre', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await simularBanco(page)
  await page.goto(naVitrine())
  await page.getByRole('heading', { name: 'Relatórios', level: 1 }).click()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: /^Produtos vendidos/ })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('indicador-pagina')).toBeVisible()
})

test('RL-02 · relatório sem permissão não aparece', async ({ page }) => {
  await simularBanco(page)
  await page.goto(naVitrine('/host/relatorios', '&permissoes=host.acessar,relatorios.ver'))
  await expect(page.getByRole('button', { name: /^Vendas por período/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Fechamento/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Financeiro' })).toHaveCount(0)
})

test('RL-02 · captura da H23', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularBanco(page)
  await page.goto(naVitrine())
  await expect(page.getByLabel('De')).toHaveValue('01/11/2026')
  await capturarTela(page, 'H23', testInfo)
})
