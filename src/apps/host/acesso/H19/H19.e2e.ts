// RT-04 · H19 Usuários e permissões no navegador (390, 1180, 1440), pela vitrine: moldura real do HOST,
// H19 de verdade e a fonte em memória. Nada vai ao banco (registrar_acesso simulado).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const VITRINE = '/src/apps/host/acesso/H19/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: import('@playwright/test').Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Usuários e permissões', level: 1 })).toBeVisible()
  await expect(page.getByText('Arthur').first()).toBeVisible()
}

test('RT-04 · captura da H19', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H19', testInfo)
})

test('RT-04 · captura da janela Editar usuário', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  const tela = testInfo.project.name
  if (tela === 'celular') await page.getByRole('option', { name: /Arthur/ }).tap()
  else await page.getByRole('row', { name: /Arthur/ }).dblclick()
  await expect(page.getByRole('dialog', { name: 'Editar usuário · Arthur' })).toBeVisible()
  await capturarTela(page, 'H19-editar', testInfo, { paginaInteira: false })
})

test('RT-04 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-04 · Novo usuário: senha curta e nome repetido são recusados no campo', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const novo = page.getByRole('button', { name: 'Novo usuário' })
  if (toque) await novo.tap()
  else await novo.click()
  const janela = page.getByRole('dialog', { name: 'Novo usuário' })
  await janela.getByLabel('Nome').fill('Carla')
  await janela.getByLabel('Senha', { exact: true }).fill('12')
  await janela.getByLabel('Confirmar senha').fill('12')
  if (toque) await janela.getByRole('button', { name: /Salvar/ }).tap()
  else await page.keyboard.press('Enter')
  await expect(janela.getByText('Já existe um usuário com esse nome')).toBeVisible()
  await expect(janela.getByText('A senha precisa ter no mínimo 6 dígitos')).toBeVisible()
})

test('RT-04 · Esc fecha a janela e volta à lista (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('grid', { name: 'Usuários' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: /Editar usuário/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-04 · sem a permissão, salvar pede a senha do administrador e grava com o token', async ({ page }, testInfo) => {
  await abrir(page, '?pedeSenha=1')
  const toque = !!testInfo.project.use.hasTouch
  const tocar = async (l: import('@playwright/test').Locator) => (toque ? l.tap() : l.click())
  if (testInfo.project.name === 'celular') {
    await tocar(page.getByRole('radio', { name: 'Gerente' }))
    await tocar(page.getByRole('switch', { name: 'Fazer backup' }))
  } else {
    await tocar(page.getByRole('checkbox', { name: 'Fazer backup · Gerente' }))
  }
  await tocar(page.getByRole('button', { name: 'Salvar alterações' }))
  const senha = page.getByRole('dialog', { name: 'Senha do administrador' })
  await expect(senha).toBeVisible()
  await senha.getByLabel('Senha de Lucas').fill('9999')
  await tocar(senha.getByRole('button', { name: /Autorizar/ }))
  await expect(senha.getByText('Senha do administrador incorreta')).toBeVisible()
  await senha.getByLabel('Senha de Lucas').fill('1234')
  await tocar(senha.getByRole('button', { name: /Autorizar/ }))
  await expect(page.getByText('Permissões dos perfis salvas')).toBeVisible()
  const gravou = await page.evaluate(() => {
    const f = (window as unknown as { fonteH19: { estado: { perfilPermissoes: Record<string, string[]> } } }).fonteH19
    return f.estado.perfilPermissoes['perfil-ger'].includes('backup.fazer')
  })
  expect(gravou).toBe(true)
})
