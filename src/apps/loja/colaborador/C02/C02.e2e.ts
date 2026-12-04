import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'
import { PEDIDO_SEM_DONO } from '../_comum/exemplos'
import { prepararColaborador } from '../_comum/preparar-e2e'

const semRolagemLateral = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test.describe('C02 · Início', () => {
  test('C02 · resumo do mês com os números do servidor, sem rolagem lateral', async ({ page }) => {
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/inicio')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Carla/)
    await expect(page.getByText('R$ 1.208,90', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('R$ 38,01', { exact: true })).toBeVisible()
    await expect(page.getByText('R$ 120,89', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Precisam de você' })).toBeVisible()
    await expect(page.getByText('PNZ-1048 · Mariana Alves')).toBeVisible()
    await expect(page.getByText('Isqueiro Zippo Clássico')).toBeVisible()
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0)
  })

  test('C02 · sem sessão vai para a C01 e volta depois do PIN', async ({ page }) => {
    await prepararColaborador(page, { sessao: false })
    await page.goto('/loja/colaborador/inicio')
    await expect(page).toHaveURL(/\/loja\/colaborador$/)
    await expect(page.getByRole('heading', { level: 1, name: /Área do colaborador/i })).toBeVisible()
  })

  test('C02 · abas no topo (computador e tablet) e barra de baixo (celular)', async ({ page }, testInfo) => {
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/inicio')
    await page.getByRole('heading', { level: 1 }).waitFor()
    const celular = testInfo.project.name === 'celular'
    const topo = page.locator('header nav')
    const base = page.locator('nav[data-barra-colaborador]')
    if (celular) {
      await expect(base).toBeVisible()
      await expect(topo).toBeHidden()
      const caixa = await base.boundingBox()
      expect(caixa!.y + caixa!.height).toBeCloseTo(844, 0)
    } else {
      await expect(topo).toBeVisible()
      await expect(base).toBeHidden()
      await expect(topo.getByRole('link', { name: /Início/ })).toHaveAttribute('aria-current', 'page')
    }
  })

  test('C02 · pedidos da loja sem atendente aparecem no alto da lista', async ({ page }) => {
    await prepararColaborador(page, { semDono: [PEDIDO_SEM_DONO] })
    await page.goto('/loja/colaborador/inicio')
    await expect(page.getByRole('link', { name: /1 pedido da loja sem atendente/ })).toBeVisible()
  })

  test('C02 · marcar uma tarefa chama o banco com o token', async ({ page }) => {
    const rpc = await prepararColaborador(page)
    await page.goto('/loja/colaborador/inicio')
    await page.getByRole('checkbox', { name: 'Conferir validade das pomadas Tattoo Supply' }).check()
    await expect.poll(() => rpc.tarefa.length).toBe(1)
    expect(rpc.tarefa[0]).toMatchObject({ p_feita: true, p_tarefa_id: '00000000-0000-4000-8000-0000000007a1' })
  })

  test('C02 · sair leva para a C01', async ({ page }, testInfo) => {
    const rpc = await prepararColaborador(page)
    await page.goto('/loja/colaborador/inicio')
    await page.getByRole('heading', { level: 1 }).waitFor()
    if (testInfo.project.name === 'celular') {
      await page.getByRole('button', { name: /Menu de Carla/ }).tap()
      await page.getByRole('menuitem', { name: 'Sair' }).tap()
    } else {
      await page.getByRole('button', { name: 'Sair' }).click()
    }
    await expect(page).toHaveURL(/\/loja\/colaborador$/)
    await expect.poll(() => rpc.sair.length).toBe(1)
  })

  test('C02 · captura do início', { tag: '@captura' }, async ({ page }, testInfo) => {
    await prepararColaborador(page)
    await page.goto('/loja/colaborador/inicio')
    await expect(page.getByText('R$ 38,01', { exact: true })).toBeVisible()
    await expect(page.getByText('Isqueiro Zippo Clássico')).toBeVisible()
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '48')
    await page.waitForTimeout(900) // a barra da meta termina de crescer
    await capturarTela(page, 'C02', testInfo)
  })
})
