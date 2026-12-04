import type { Page } from '@playwright/test'
import { test, expect, capturarTela, simularRpc } from '@testes/e2e/utilitarios/teste'

const PERFIS = [
  { slug: 'carla', nome: 'Carla', sigla: 'pnz', cor: null },
  { slug: 'joao', nome: 'João', sigla: 'pnz', cor: 'y' },
  { slug: 'bia', nome: 'Bia', sigla: 'lem', cor: 'p' },
]

const linhaEntrar = () => ({
  sessao: '5f0c2c9e-0000-4000-8000-0000000000a1',
  expira_em: new Date(Date.now() + 12 * 3600_000).toISOString(),
  colaborador_id: '00000000-0000-4000-8000-00000000c001',
  nome: 'Carla',
  loja: 'PNZ',
  slug: 'carla',
  erro: null,
})

async function comPerfis(page: Page) {
  await page.addInitScript((perfis) => {
    if (!localStorage.getItem('smokehouse.colaborador.perfis')) localStorage.setItem('smokehouse.colaborador.perfis', JSON.stringify(perfis))
  }, PERFIS)
}

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test.describe('C01 · Entrar (PIN)', () => {
  test('C01 · primeiro acesso: loja, usuário e PIN, sem rolagem lateral', async ({ page }) => {
    await page.goto('/loja/colaborador')
    await expect(page.getByRole('heading', { level: 1, name: /Área do colaborador/i })).toBeVisible()
    await expect(page.getByRole('radio', { name: /PNZ/ })).toBeChecked()
    await expect(page.getByLabel('Usuário')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeDisabled()
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0)
  })

  test('C01 · entra com o PIN, vai para o início e só o token fica no aparelho', async ({ page }) => {
    const chamadas = await simularRpc(page, 'colaborador_entrar', [linhaEntrar()])
    await page.goto('/loja/colaborador')
    await page.locator('label', { hasText: 'LEM' }).click()
    await page.getByLabel('Usuário').fill('Carla')
    await page.getByLabel(/^PIN/).fill('4821')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/loja\/colaborador\/inicio$/)
    expect(chamadas).toEqual([{ p_loja: 'LEM', p_colaborador: 'carla', p_pin: '4821' }])
    const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    expect(guardado).not.toContain('4821')
    expect(guardado).toContain('5f0c2c9e-0000-4000-8000-0000000000a1')
  })

  test('C01 · PIN incorreto: avisa, esvazia o campo e continua na tela', async ({ page }) => {
    await simularRpc(page, 'colaborador_entrar', [{ sessao: null, expira_em: null, colaborador_id: null, nome: null, loja: null, slug: null, erro: 'PIN incorreto' }])
    await comPerfis(page)
    await page.goto('/loja/colaborador')
    await page.getByLabel(/^PIN/).fill('0000')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toHaveText('PIN incorreto')
    await expect(page.getByLabel(/^PIN/)).toHaveValue('')
    await expect(page).toHaveURL(/\/loja\/colaborador$/)
  })

  test('C01 · teclado no computador: digita e Enter entra; Esc limpa e depois volta', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    await simularRpc(page, 'colaborador_entrar', [linhaEntrar()])
    await comPerfis(page)
    await page.goto('/loja/colaborador')
    await expect(page.getByLabel(/^PIN de Carla/)).toBeFocused()
    await page.keyboard.type('12')
    await page.keyboard.press('Escape')
    await expect(page.getByLabel(/^PIN/)).toHaveValue('')
    await page.keyboard.type('1234')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/loja\/colaborador\/inicio$/)
  })

  test('C01 · toque no cartão escolhe o colaborador', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    await comPerfis(page)
    await page.goto('/loja/colaborador')
    await page.getByRole('button', { name: /^João\s*Loja/ }).tap()
    await expect(page.getByText('PIN de João', { exact: true })).toBeVisible()
  })

  test('C01 · captura da tela com os cartões e o PIN começado', { tag: '@captura' }, async ({ page }, testInfo) => {
    await comPerfis(page)
    await page.goto('/loja/colaborador')
    await page.getByLabel(/^PIN/).pressSequentially('12')
    await expect(page.locator('[data-pin-casa]')).toHaveCount(4)
    await capturarTela(page, 'C01', testInfo)
  })
})
