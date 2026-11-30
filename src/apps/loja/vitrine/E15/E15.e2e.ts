import type { Page } from '@playwright/test'
import { test, expect, capturarTela } from '@testes/e2e/utilitarios/teste'

const atribuicao = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('loja.colaborador') ?? 'null'))

test.describe('E15 · Link do colaborador', () => {
  test('E15 · link da Carla grava a atribuição e cai na vitrine da PNZ', async ({ page }) => {
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    expect(await atribuicao(page)).toMatchObject({ nome: 'Carla', sigla: 'pnz' })
  })

  test('E15 · colaborador inexistente cai na vitrine sem atribuição', async ({ page }) => {
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    await page.goto('/loja/pnz/v/ninguem')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    expect(await atribuicao(page)).toBeNull()
  })

  test('E15 · voltar não reabre o link (a vitrine substitui o endereço do link)', async ({ page }) => {
    await page.goto('/loja/previa/E15/lem')
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/loja\/previa\/E15\/lem$/)
  })

  test('E15 · faixa do colaborador no lugar certo em cada largura', async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    await page.goto('/loja/previa/E15/pnz')
    const faixa = page.getByRole('region', { name: 'Atendimento: Carla' })
    await expect(faixa).toBeVisible()
    await expect(faixa.getByText('Você está comprando pelo link de Carla', { exact: false }).filter({ visible: true }).first()).toBeVisible()
    const selo = faixa.getByText('Atendimento: Carla', { exact: true })
    if (testInfo.project.name === 'celular') {
      // no celular o título é "Atendimento: Carla" e não há selo à direita
      await expect(selo).toHaveCount(2)
      await expect(selo.nth(0)).toBeVisible()
      await expect(selo.nth(1)).toBeHidden()
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(sobra).toBeLessThanOrEqual(0)
    } else {
      await expect(selo.nth(0)).toBeHidden()
      await expect(selo.nth(1)).toBeVisible()
    }
  })

  test('E15 · na outra loja a faixa não aparece', async ({ page }) => {
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    await page.goto('/loja/previa/E15/lem')
    await expect(page.getByText('Sem atribuição: a vitrine abre como sempre')).toBeVisible()
    await expect(page.locator('[data-faixa="colaborador"]')).toHaveCount(0)
  })

  test('E15 · captura da faixa do colaborador', { tag: '@captura' }, async ({ page }, testInfo) => {
    await page.goto('/loja/pnz/v/carla')
    await expect(page).toHaveURL(/\/loja\/pnz$/)
    await page.goto('/loja/previa/E15/pnz')
    await expect(page.getByRole('region', { name: 'Atendimento: Carla' })).toBeVisible()
    await capturarTela(page, 'E15', testInfo)
  })
})
