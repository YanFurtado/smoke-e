// RT-01 · moldura do HOST no navegador (390, 1180, 1440), pela vitrine (moldura real, telas de exemplo,
// sessão falsa). O registro de acessos é simulado: nada é gravado no banco.
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../tests/e2e/utilitarios/teste'

const VITRINE = '/src/apps/host/_moldura/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

test('RT-01 · captura da moldura do HOST', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host`)
  await expect(page.getByRole('heading', { name: 'Início', level: 1 })).toBeVisible()
  await capturarTela(page, 'HOST-moldura', testInfo)
})

test('RT-01 · captura do menu em folha no celular', { tag: '@captura' }, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'só celular')
  await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host/caixas&lojas=2`)
  await page.getByRole('button', { name: 'Abrir o menu · Caixas' }).tap()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible()
  await capturarTela(page, 'HOST-menu-celular', testInfo, { paginaInteira: false })
})

test('RT-01 · telas sem permissão não aparecem no menu', async ({ page }, testInfo) => {
  const acessos = await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host/caixas&permissoes=host.acessar,vitrine.h03,vitrine.h04`)
  await expect(page.getByRole('heading', { name: 'Caixas', level: 1 })).toBeVisible()
  if (testInfo.project.name === 'celular') {
    await page.getByRole('button', { name: 'Abrir o menu · Caixas' }).tap()
    const lista = page.getByRole('dialog', { name: 'Menu' }).getByRole('navigation', { name: 'Menu' })
    await expect(lista.getByRole('link')).toHaveText(['Caixas', 'Clientes'])
  } else {
    const nav = page.getByRole('navigation', { name: 'Menu da Retaguarda' })
    await expect(nav.getByRole('link')).toHaveText(['Caixas', 'Clientes'])
    await expect(nav.getByText('Cadastros')).toHaveCount(0)
  }
  expect(acessos).toContainEqual({ p_tela: 'H03', p_acao: 'tela' })
})

test('RT-01 · tela sem permissão digitada na barra vai para a primeira liberada', async ({ page }) => {
  await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host/usuarios&permissoes=host.acessar,vitrine.h03`)
  await expect(page.getByRole('heading', { name: 'Caixas', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Usuários', level: 1 })).toHaveCount(0)
})

test('RT-01 · menu muda de tela (clique no computador, toque no tablet e celular)', async ({ page }, testInfo) => {
  const acessos = await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host`)
  if (testInfo.project.name === 'celular') {
    await page.getByRole('button', { name: 'Abrir o menu · Início' }).tap()
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Fornecedores' }).tap()
    await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0)
  } else {
    const nav = page.getByRole('navigation', { name: 'Menu da Retaguarda' })
    if (testInfo.project.use.hasTouch) await nav.getByRole('link', { name: 'Fornecedores' }).tap()
    else await nav.getByRole('link', { name: 'Fornecedores' }).click()
    await expect(nav.getByRole('link', { name: 'Fornecedores' })).toHaveAttribute('aria-current', 'page')
  }
  await expect(page.getByRole('heading', { name: 'Fornecedores', level: 1 })).toBeVisible()
  await expect.poll(() => acessos.map((a) => (a as { p_tela: string }).p_tela)).toEqual(['H02', 'H21'])
})

test('RT-01 · moldura no celular sem rolagem lateral', async ({ page }) => {
  await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host`)
  await expect(page.getByRole('heading', { name: 'Início', level: 1 })).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-01 · Esc fecha o menu do usuário (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await simularRpc(page, 'registrar_acesso', null)
  await page.goto(`${VITRINE}?url=/host&lojas=2`)
  await page.getByRole('button', { name: 'Usuário: Lucas' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Loja LEM · Luís Eduardo Magalhães' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu', { name: 'Usuário' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Usuário: Lucas' })).toBeFocused()
})
