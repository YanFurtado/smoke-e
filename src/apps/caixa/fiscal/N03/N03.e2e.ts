// FS-01 · N03 DANFE NFC-e no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade, sessão falsa: Arthur, Terminal 01).
// A nota (REST), a função fiscal-arquivo e o XML no bucket são respondidos aqui: nenhum dado fica no banco e nada vai à SEFAZ. A impressão
// do navegador é contada (um iframe escondido com a página de 80 mm por impressão); window.print "fecha" na hora.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { detalheRest, notasRest, tributosRest } from '../N04/exemplo'
import type { NotaEmitida } from '../_comum/emissao'
import { notaRest } from '../N02/exemplo'
import { simularDanfe } from './apoio-e2e'
import { CHAVE, NFCE_ID, NOTA_EM_CONTINGENCIA, NOTA_HOMOLOGACAO, NOTA_PRODUCAO, xmlNfce } from './exemplo'

const SERVIDOR = '2026-11-24T17:42:40-03:00'
const vitrine = (caminho: string) => `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(caminho)}`
const DANFE = `/caixa/nfce/danfe?nfce=${NFCE_ID}`
const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T08:00:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 },
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR,
}

function responder(route: Route, corpo: unknown, status = 200) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': origem, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

interface Cenario {
  nota: NotaEmitida
  xml: string
  /** A função fiscal-arquivo não acha o XML. */
  semXml?: boolean
}

async function abrir(page: Page, c: Cenario, caminho = DANFE) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  // fiscal-arquivo + XML do bucket, impressão do navegador que "fecha" na hora (uma impressão = um iframe de 80 mm) e sem compartilhamento
  const apoio = await simularDanfe(page, { xml: c.xml, semXml: c.semXml })
  await page.route(/\/rest\/v1\/nfce\?/, (r) => {
    const url = r.request().url()
    // a N03 lê a nota com as colunas da emissão; a N04 (lista e detalhe) lê com as dela
    if (/transmitindo_desde/.test(url)) return responder(r, notaRest(c.nota))
    return responder(r, /[?&]id=eq\./.test(url) ? detalheRest() : notasRest())
  })
  await page.route(/\/rest\/v1\/nfce_itens_tributos\?/, (r) => responder(r, tributosRest()))
  await page.goto(vitrine(caminho))
  return apoio
}

const bobina = (page: Page) => page.getByRole('document', { name: 'DANFE NFC-e' })
const lateral = (page: Page) => page.getByRole('complementary', { name: 'DANFE NFC-e' })
// o rodapé da moldura também mostra "Enter Reimprimir": o botão da tela é o de dentro dela
const reimprimir = (page: Page) => page.getByTestId('n03').getByRole('button', { name: /^Reimprimir/ })

async function rolarAteOFim(page: Page) {
  await page.evaluate(() => {
    for (const el of [document.querySelector('[data-testid=n03]'), document.querySelector('[aria-label="DANFE na tela"]')]) if (el) el.scrollTop = el.scrollHeight
  })
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

async function tocarOuClicar(page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }, nome: RegExp | string) {
  const b = page.getByTestId('n03').getByRole('button', { name: nome }).filter({ visible: true }).first()
  if (testInfo.project.use.hasTouch) await b.tap()
  else await b.click()
}

test.describe('N03 · DANFE NFC-e', () => {
  test('FS-01 · captura: DANFE autorizado com QR Code, chave, consumidor e protocolo', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { impressoes } = await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce() })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    await expect(bobina(page)).toContainText('SMOKE HOUSE TABACARIA')
    await expect(bobina(page)).toContainText('001 Seda Zomo King Size Brown')
    await expect(bobina(page)).toContainText('Valor a pagar R$')
    await expect(bobina(page)).toContainText('Consumidor CPF 123.456.789-09')
    await expect(bobina(page)).toContainText('Protocolo de autorização 126260019482317')
    await expect(bobina(page).locator('svg')).toBeVisible() // o QR Code
    await expect(reimprimir(page)).toBeFocused()
    if (testInfo.project.name !== 'celular') {
      await expect(lateral(page)).toContainText('DANFE NFC-e · 80 mm')
      await expect(lateral(page)).toContainText('4.823 · série 1')
      await expect(lateral(page)).toContainText('Produção')
    }
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N03', testInfo)
    // o fim do papel: QR Code, protocolo e data de autorização (a bobina rola sozinha; no celular rola a página)
    await rolarAteOFim(page)
    await expect(bobina(page)).toContainText('Data de autorização 24/11/2026 17:42:53')
    await capturarTela(page, 'N03-fim', testInfo, { paginaInteira: false })
    expect(impressoes()).toBe(0) // só mostrou: quem imprimiu foi a N02, na emissão
  })

  test('FS-01 · captura: homologação sai com a marca SEM VALOR FISCAL, no papel e na tela', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_HOMOLOGACAO, xml: xmlNfce({ ambiente: 2 }) })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    await expect(bobina(page)).toContainText('SEM VALOR FISCAL')
    await expect(page.getByText('Homologação: sem valor fiscal')).toBeVisible()
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N03-homologacao', testInfo)
  })

  test('FS-06 · captura: contingência sai com a marca, sem protocolo e em duas vias', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_EM_CONTINGENCIA, xml: xmlNfce({ contingencia: true }) })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    await expect(bobina(page)).toContainText('EMITIDA EM CONTINGÊNCIA')
    await expect(bobina(page)).toContainText('Via estabelecimento')
    await expect(bobina(page)).not.toContainText('Protocolo de autorização')
    await expect(page.getByText('Emitida em contingência', { exact: true })).toBeVisible()
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N03-contingencia', testInfo)
  })

  test('FS-01 · Reimprimir manda uma impressão e mostra a hora do servidor; Enter faz o mesmo', async ({ page }, testInfo) => {
    const { impressoes } = await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce() })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    await tocarOuClicar(page, testInfo, /^Reimprimir/)
    await expect.poll(impressoes).toBe(1)
    if (testInfo.project.name !== 'celular') await expect(page.getByTestId('n03-impresso')).toHaveText(/^Impresso às 17:42:\d\d$/)
    await expect(reimprimir(page)).toBeEnabled()
    await expect(reimprimir(page)).toBeFocused() // o foco volta ao botão: Enter reimprime sem o mouse
    if (!testInfo.project.use.hasTouch) {
      await page.keyboard.press('Enter')
      await expect.poll(impressoes).toBe(2)
    }
    await expect(reimprimir(page)).toBeEnabled()
  })

  test('FS-01 · Enviar XML baixa o arquivo com a chave no nome onde o aparelho não compartilha', async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce() })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    const baixou = page.waitForEvent('download')
    await tocarOuClicar(page, testInfo, 'Enviar XML')
    const arquivo = await baixou
    expect(arquivo.suggestedFilename()).toBe(`${CHAVE}-nfce.xml`)
    await expect(page.getByText(/o XML foi baixado/)).toBeVisible()
  })

  test('FS-01 · sem o XML da nota: mostra o motivo, deixa tentar de novo e abrir o PDF do serviço', async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce(), semXml: true })
    await expect(page.getByRole('alert')).toContainText(/Não foi possível|XML/, { timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Abrir em PDF' })).toBeVisible()
    await expect(reimprimir(page)).toBeDisabled()
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N03-sem-xml', testInfo)
  })

  test('FS-08 · da N04: Reimprimir DANFE abre a N03 e Voltar traz a lista de volta', async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce() }, '/caixa/nfce/notas')
    await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Mariana Albuquerque').first()).toBeVisible()
    if (testInfo.project.name === 'celular') {
      await page.getByRole('region', { name: 'Lista de notas' }).getByText('Mariana Albuquerque').first().tap()
      await page.getByRole('button', { name: /DANFE/ }).tap()
    } else {
      await page.getByRole('button', { name: 'Ações da NFC-e 4.823' }).click()
      await page.getByRole('menuitem', { name: /Reimprimir DANFE/ }).click()
    }
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    await semRolagemLateral(page)
    await tocarOuClicar(page, testInfo, /^Voltar/)
    await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible()
  })

  test('FS-01 · aberto direto no endereço, Esc (ou Voltar) leva às notas emitidas', async ({ page }, testInfo) => {
    await abrir(page, { nota: NOTA_PRODUCAO, xml: xmlNfce() })
    await expect(bobina(page)).toBeVisible({ timeout: 15_000 })
    if (testInfo.project.use.hasTouch) await tocarOuClicar(page, testInfo, /^Voltar/)
    else await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'Notas emitidas' })).toBeVisible({ timeout: 15_000 })
  })
})
