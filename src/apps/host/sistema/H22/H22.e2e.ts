// RT-05 · H22 Integrações no navegador (390, 1180, 1440), pela vitrine (fonte em memória).
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import type { Locator, Page } from '@playwright/test'

const VITRINE = '/src/apps/host/sistema/H22/vitrine/index.html'

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
  await simularRpc(page, 'registrar_acesso', null)
})

async function abrir(page: Page, busca = '') {
  await page.goto(`${VITRINE}${busca}`)
  await expect(page.getByRole('heading', { name: 'Integrações', level: 1 })).toBeVisible()
  await expect(page.getByRole('article', { name: 'PIX' })).toBeVisible()
}

const tocar = (toque: boolean) => (l: Locator) => (toque ? l.tap() : l.click())
const estado = (page: Page) =>
  page.evaluate(() => (window as unknown as { fonteH22: { dados: { integracoes: { tipo: string; situacao: string; configuracao: Record<string, unknown> }[] } } }).fonteH22.dados.integracoes)

test('RT-05 · captura da H22', { tag: '@captura' }, async ({ page }, testInfo) => {
  await abrir(page)
  await capturarTela(page, 'H22', testInfo)
})

test('RT-05 · Configurar a contabilidade muda a situação do cartão', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  const c = page.getByRole('article', { name: 'Envio para a contabilidade' })
  await expect(c.getByText('Falta configurar')).toBeVisible()
  await tocar(toque)(c.getByRole('button', { name: /Configurar/ }))
  const j = page.getByRole('dialog', { name: 'Envio para a contabilidade · Configurar' })
  await j.getByLabel('E-mail do contador').fill('contador@exemplo.com.br')
  await tocar(toque)(j.getByRole('button', { name: 'Salvar' }))
  await expect(c.getByText('Configurada')).toBeVisible()
  await expect(page.getByText('Envio para a contabilidade: configurada')).toBeVisible()
  const i = (await estado(page)).find((x) => x.tipo === 'contabilidade')
  expect(i).toMatchObject({ situacao: 'configurada', configuracao: { email: 'contador@exemplo.com.br', dia: 5 } })
})

test('RT-05 · PIX com chave inválida mostra o erro na janela', async ({ page }, testInfo) => {
  await abrir(page)
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('article', { name: 'PIX' }).getByRole('button', { name: /Configurar/ }))
  const j = page.getByRole('dialog', { name: 'PIX · Configurar' })
  await j.getByLabel('Chave PIX').fill('11222333000180')
  await tocar(toque)(j.getByRole('button', { name: 'Salvar' }))
  await expect(j.getByText('Chave PIX inválida para o tipo CNPJ')).toBeVisible()
})

test('RT-05 · MD-e fica desligado e a lista de terceiros aparece', async ({ page }) => {
  await abrir(page)
  await expect(page.getByRole('article', { name: 'Notas fiscais (MD-e)' }).getByRole('button', { name: /Configurar/ })).toBeDisabled()
  const s = page.getByRole('region', { name: 'O que falta de terceiros' })
  await expect(s.getByText('NFC-e (SEFAZ-PE e SEFAZ-BA)')).toBeVisible()
  await expect(s.getByText('TEF e maquininha')).toBeVisible()
})

test('RT-05 · pede a senha do administrador e grava (?pedeSenha=1)', async ({ page }, testInfo) => {
  await abrir(page, '?pedeSenha=1')
  const toque = !!testInfo.project.use.hasTouch
  await tocar(toque)(page.getByRole('article', { name: 'Central do cliente' }).getByRole('button', { name: /Configurar/ }))
  const j = page.getByRole('dialog', { name: 'Central do cliente · Configurar' })
  await tocar(toque)(j.getByRole('switch', { name: 'Mostra as compras' }))
  await tocar(toque)(j.getByRole('button', { name: 'Salvar' }))
  const s = page.getByRole('dialog', { name: 'Senha do administrador' })
  await s.getByLabel('Senha de Lucas').fill('1234')
  await tocar(toque)(s.getByRole('button', { name: /Autorizar/ }))
  await expect(page.getByText('Central do cliente: configurada')).toBeVisible()
})

test('RT-05 · Esc fecha a janela de Configurar (computador)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
  await abrir(page)
  await page.getByRole('article', { name: 'Backup na nuvem' }).getByRole('button', { name: /Configurar/ }).click()
  await expect(page.getByRole('dialog', { name: 'Backup na nuvem · Configurar' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('RT-05 · celular sem rolagem lateral', async ({ page }) => {
  await abrir(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})
