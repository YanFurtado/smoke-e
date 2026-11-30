// RT-01 · H01 Entrar no HOST, no navegador de verdade (390, 1180, 1440).
// O banco da VPS não recebe escrita: Auth e RPCs que gravam são simulados aqui.
import type { Page } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'

const AGORA = '2026-11-30T10:00:00-03:00'

/** JWT só no formato (o navegador não confere assinatura; as rotas abaixo respondem por ele). */
function jwtFalso(sub: string) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp })}.assinatura`
}

function sessaoBanco(permissoes: string[]) {
  return {
    usuario: { id: 'u-1', nome: 'Lucas', login: 'lucas', email: 'lucas@exemplo.test', principal: false },
    perfil: { id: 'p-1', codigo: 'gerente', nome: 'Gerente', eh_administrador: false, autoriza_caixa: true, limite_desconto: 20 },
    loja_id: 'loja-pnz',
    lojas: [{ id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', uf: 'PE' }],
    terminal_fixo: null,
    permissoes,
    agora: AGORA,
  }
}

/** Simula o login: e-mail do usuário, Auth (senha 123456), minha_sessao, lojas, terminais, registro de acessos e sair. */
async function simularLogin(page: Page, permissoes = ['host.acessar', 'host.inicio']) {
  await simularRpc(page, 'email_do_login', (corpo) => ((corpo as { p_login?: string })?.p_login?.toLowerCase() === 'lucas' ? 'lucas@exemplo.test' : null))
  await page.route(/\/auth\/v1\/token/, async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
    const corpo = req.postDataJSON() as { email?: string; password?: string }
    const headers = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-credentials': 'true' }
    if (corpo.password !== '123456') {
      return route.fulfill({ status: 400, headers, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } })
    }
    const user = { id: 'auth-1', aud: 'authenticated', role: 'authenticated', email: corpo.email, app_metadata: {}, user_metadata: {}, created_at: AGORA }
    return route.fulfill({
      status: 200,
      headers,
      json: { access_token: jwtFalso('auth-1'), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-1', user },
    })
  })
  await page.route(/\/auth\/v1\/logout/, (route) =>
    route.fulfill({ status: 204, headers: { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*', 'access-control-allow-headers': '*' } }),
  )
  await page.route(/\/rest\/v1\/(lojas|terminais)/, (route) => {
    const lojas = route.request().url().includes('/lojas')
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: lojas ? [{ id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', cidade: 'Petrolina', uf: 'PE' }] : [],
    })
  })
  await simularRpc(page, 'minha_sessao', sessaoBanco(permissoes))
  return simularRpc(page, 'registrar_acesso', null)
}

async function entrarCom(page: Page, usuario: string, senha: string, toque: boolean) {
  await page.getByRole('combobox', { name: 'Usuário' }).fill(usuario)
  await page.getByLabel('Senha').fill(senha)
  if (toque) await page.getByRole('button', { name: /Entrar/ }).tap()
  else await page.getByLabel('Senha').press('Enter')
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, AGORA, { parado: true })
})

test('RT-01 · captura da H01', { tag: '@captura' }, async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('smoke.pdv.usuarios', JSON.stringify([{ login: 'lucas', nome: 'Lucas' }]))
    localStorage.setItem('smoke.pdv.ultima-loja', JSON.stringify({ sigla: 'PNZ', cidade: 'Petrolina', uf: 'PE' }))
  })
  await page.goto('/host/entrar')
  await expect(page.getByRole('combobox', { name: 'Usuário' })).toHaveValue('Lucas')
  await expect(page.getByLabel('Senha')).toBeFocused()
  await page.getByLabel('Senha').fill('1234')
  if (testInfo.project.name !== 'celular') await expect(page.getByText('Servidor conectado')).toBeVisible()
  await capturarTela(page, 'H01', testInfo)
})

test('RT-01 · sem login, /host leva ao H01 guardando a tela pedida', async ({ page }) => {
  await page.goto('/host')
  await expect(page).toHaveURL(/\/host\/entrar\?volta=%2Fhost$/)
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Menu da Retaguarda' })).toHaveCount(0)
})

test('RT-01 · H01 no celular sem rolagem lateral', async ({ page }) => {
  await page.goto('/host/entrar')
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})

test('RT-01 · senha errada: "Usuário ou senha incorretos"', async ({ page }, testInfo) => {
  await simularLogin(page)
  await page.goto('/host/entrar')
  await entrarCom(page, 'lucas', 'errada', !!testInfo.project.use.hasTouch)
  await expect(page.getByText('Usuário ou senha incorretos')).toBeVisible()
  await expect(page.getByLabel('Senha')).toHaveValue('')
})

test('RT-01 · entra pelo usuário, grava o acesso e abre a Retaguarda', async ({ page }, testInfo) => {
  const acessos = await simularLogin(page)
  await page.goto('/host/entrar?volta=%2Fhost')
  await entrarCom(page, 'lucas', '123456', !!testInfo.project.use.hasTouch)
  await expect(page).not.toHaveURL(/\/host\/entrar/)
  await expect(page.getByRole('button', { name: 'Usuário: Lucas' })).toBeVisible()
  expect(acessos[0]).toEqual({ p_tela: 'H01', p_acao: 'entrar' })
})

test('RT-01 · usuário sem acesso ao HOST não entra', async ({ page }, testInfo) => {
  const acessos = await simularLogin(page, ['caixa.vender'])
  await page.goto('/host/entrar')
  await entrarCom(page, 'lucas', '123456', !!testInfo.project.use.hasTouch)
  await expect(page.getByText('Lucas não tem acesso à Retaguarda. Entre com outro usuário.')).toBeVisible()
  await expect(page).toHaveURL(/\/host\/entrar$/)
  expect(acessos).toEqual([])
})
