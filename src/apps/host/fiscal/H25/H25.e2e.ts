// FS-01/FS-02 · H25 Fiscal no navegador de verdade (390, 1180, 1440), dentro da moldura do HOST.
// Abre pela vitrine (sessão falsa). Leituras e RPCs respondidas aqui; nada vai ao banco nem às functions.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { CONFIG_COMPLETA, CONFIG_SEM_SEGREDOS, MAIS_ANTIGA, ULTIMA_INUT, VERSAO_TABELAS } from './exemplo'

const VITRINE = '/src/apps/host/fiscal/H25/vitrine/index.html?url=/host/fiscal'

function responder(route: Route, corpo: unknown) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origem }, body: JSON.stringify(corpo) })
}

async function simular(page: Page, config: object) {
  await page.route(/\/rest\/v1\/nfce\?/, (r) => responder(r, [{ dh_cont: MAIS_ANTIGA, dh_emi: MAIS_ANTIGA }]))
  await page.route(/\/rest\/v1\/inutilizacoes\?/, (r) => responder(r, [{ serie: ULTIMA_INUT.serie, numero_final: ULTIMA_INUT.numero, criado_em: ULTIMA_INUT.criadoEm }]))
  await page.route(/\/rest\/v1\/tabelas_rtc_versoes\?/, (r) =>
    responder(r, [{ versao: VERSAO_TABELAS.versao, data_versao_db: VERSAO_TABELAS.dataVersao, sincronizado_em: VERSAO_TABELAS.sincronizadoEm }]),
  )
  await simularRpc(page, 'registrar_acesso', null)
  await simularRpc(page, 'config_fiscal', (c: unknown) => ({ ...config, loja_id: (c as { p_loja_id: string }).p_loja_id }))
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

test.beforeEach(async ({ page }) => {
  await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
})

test('FS-01 · captura da H25 (loja configurada)', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simular(page, CONFIG_COMPLETA)
  await page.goto(VITRINE)
  await expect(page.getByRole('heading', { name: 'Fiscal', exact: true })).toBeVisible()
  await expect(page.getByText('Versão da tabela V0074 · 26/11/2026')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Certificado A1' })).toContainText('102')
  await semRolagemLateral(page)
  await capturarTela(page, 'H25', testInfo)
})

test('FS-01 · captura da H25 aguardando certificado e CSC', { tag: '@captura' }, async ({ page }, testInfo) => {
  await simular(page, CONFIG_SEM_SEGREDOS)
  await page.goto(VITRINE)
  await expect(page.getByText('Aguardando certificado e CSC')).toBeVisible()
  await semRolagemLateral(page)
  await capturarTela(page, 'H25-aguardando', testInfo)
})

test('FS-01 · salvar a opção IBS/CBS manda só ambiente e opção (sem CSC) e produção fica travada', async ({ page }, testInfo) => {
  await simular(page, CONFIG_COMPLETA)
  const chamadas = await simularRpc(page, 'salvar_config_fiscal', null)
  await page.goto(VITRINE)
  await expect(page.getByRole('radio', { name: 'Produção' })).toBeDisabled()
  const porFora = page.getByText('Por fora, no regime regular')
  if (testInfo.project.use.hasTouch) await porFora.tap()
  else await porFora.click()
  if (testInfo.project.use.hasTouch) await page.getByRole('button', { name: /Salvar alterações/ }).filter({ visible: true }).first().tap()
  else await page.keyboard.press('Enter')
  await expect(page.getByText('Alterações salvas')).toBeVisible()
  expect(chamadas[0]).toEqual({ p_loja_id: 'loja-pnz', p_dados: { ambiente: 2, ibscbs_opcao: 'por_fora' } })
})

test('FS-01 · Esc fecha a janela do certificado', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
  await simular(page, CONFIG_COMPLETA)
  await page.goto(VITRINE)
  await page.getByRole('button', { name: /Trocar certificado/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})
