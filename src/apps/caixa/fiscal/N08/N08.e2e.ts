// P1 · N08 Importar DAV no NFC-e no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade, sessão falsa:
// Arthur, Terminal 01). Os DAVs, a importação e a função fiscal-emitir são respondidos aqui.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { NOTA_AUTORIZADA, notaRest as notaRestN02 } from '../N02/exemplo'
import { notaRest } from '../N07/exemplo'
import { simularDanfe } from '../N03/apoio-e2e'
import { xmlNfce } from '../N03/exemplo'
import { DAVS, NFCE_ID, VENDA_NFCE_ID, detalheDav, detalheNfceImportada, linhasVendasEmitidas } from './exemplo'

const SERVIDOR = '2026-11-24T18:00:00-03:00'
const VITRINE = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent('/caixa/nfce/importar')}`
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
  const h = route.request().headers()
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': h['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

async function abrir(page: Page, emitir: { status: number; corpo: unknown } = { status: 200, corpo: { nfce_id: NFCE_ID, situacao: 'autorizada', chave: '26261100000000000000650010000048241381933372', serie: 1, numero: 4824, danfe_path: 'PNZ/x-danfe.pdf' } }) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  await simularRpc(page, 'vendas_emitidas', (corpo) => {
    const busca = String((corpo as { p_busca?: string }).p_busca ?? '').toLowerCase()
    return linhasVendasEmitidas(DAVS.filter((d) => !busca || String(d.numero).includes(busca) || (d.cliente ?? 'consumidor').toLowerCase().includes(busca)))
  })
  await simularRpc(page, 'venda_detalhe', (corpo) => {
    const id = (corpo as { p_venda_id: string }).p_venda_id
    return id === VENDA_NFCE_ID ? detalheNfceImportada() : detalheDav(DAVS.find((d) => d.id === id))
  })
  await simularRpc(page, 'proxima_nfce', [{ serie: 1, numero: 4824 }])
  const importar = await simularRpc(page, 'importar_dav_nfce', VENDA_NFCE_ID)
  // A N08 imprime o DANFE sozinha depois de autorizar (N03): o banco devolve a nota autorizada, o XML vem do bucket e a impressão é simulada
  const danfe = await simularDanfe(page, { xml: xmlNfce({ ambiente: 2 }) })
  await page.route(/\/rest\/v1\/nfce\?/, (r) =>
    responder(r, /transmitindo_desde/.test(r.request().url()) ? notaRestN02({ ...NOTA_AUTORIZADA, id: NFCE_ID, numero: 4824 }) : notaRest()),
  )
  const emissoes: unknown[] = []
  await page.route(/\/functions\/v1\/fiscal-emitir/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    emissoes.push(r.request().postDataJSON())
    return responder(r, emitir.corpo, emitir.status)
  })
  await page.goto(VITRINE)
  await expect(page.getByRole('dialog', { name: 'Importar DAV no NFC-e' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('n08-detalhe')).toContainText('Itens7') // o DAV 004812 (no celular o cabeçalho "DAV 004812" é o cartão da lista)
  await expect(page.getByTestId('n08-detalhe')).toContainText('4.824')
  return { importar, emissoes, impressoes: danfe.impressoes }
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

async function tocarOuClicar(page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }, nome: RegExp | string) {
  const b = page.getByRole('dialog').getByRole('button', { name: nome }).last() // o X do cabeçalho vem antes do botão do rodapé
  if (testInfo.project.use.hasTouch) await b.tap()
  else await b.click()
}

test.describe('N08 · Importar DAV no NFC-e', () => {
  test('P1 · captura da N08', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page)
    await expect(page.getByText('DAVs de hoje sem nota · Caixa de Arthur')).toBeVisible()
    await expect(page.getByRole('button', { name: /Emitir NFC-e/ })).toBeEnabled()
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N08', testInfo, { paginaInteira: false })
  })

  test('P1 · Emitir NFC-e importa o DAV 004812 no Terminal 01 e emite; autorizada, mostra a nota e o DAV passa a Importado', async ({ page }, testInfo) => {
    const { importar, emissoes, impressoes } = await abrir(page)
    await tocarOuClicar(page, testInfo, /Emitir NFC-e/)
    await expect(page.getByTestId('n08-pronta')).toContainText('NFC-e série 1 · nº 4.824 autorizada')
    // FS-01: o DANFE de 80 mm sai sozinho depois de autorizar (uma impressão)
    await expect.poll(impressoes).toBe(1)
    await expect(page.getByText('DANFE enviado à impressora.')).toBeVisible()
    expect(importar).toEqual([{ p_venda_id: DAVS[0].id, p_terminal_id: 'term-pnz-01' }])
    expect(emissoes).toEqual([{ nfce_id: NFCE_ID }])
    await semRolagemLateral(page)
    await capturarTela(page, 'N08-emitida', testInfo, { paginaInteira: false })
    await tocarOuClicar(page, testInfo, /Fechar/)
    await expect(page.getByTestId('n08-resultado')).toHaveText('NFC-e série 1 nº 4824 autorizada')
  })

  test('P15 · recusa de cadastro antes da SEFAZ: a N07 abre com a lista do serviço fiscal', async ({ page }, testInfo) => {
    await abrir(page, { status: 422, corpo: { erro: 'NFC-e recusada antes da SEFAZ', erros: ['item 5 (Piteira de vidro Squadafum 6 mm): NCM com 8 dígitos é obrigatório na nota'], codigo: 'cadastro' } })
    await tocarOuClicar(page, testInfo, /Emitir NFC-e/)
    await expect(page.getByRole('dialog', { name: /SEFAZ/ })).toBeVisible()
    await expect(page.getByTestId('n07-locais')).toContainText('NCM com 8 dígitos')
    await semRolagemLateral(page)
  })

  test('P1 · sem certificado: a NFC-e importada não fica solta, a N07 abre com o motivo no alto', async ({ page }, testInfo) => {
    await abrir(page, { status: 422, corpo: { erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado: HOST › Fiscal'], codigo: 'sem_certificado' } })
    await tocarOuClicar(page, testInfo, /Emitir NFC-e/)
    await expect(page.getByRole('dialog', { name: /SEFAZ/ })).toBeVisible()
    await expect(page.getByText('emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal')).toBeVisible()
    await semRolagemLateral(page)
  })

  test('P1 · busca por cliente troca o DAV escolhido', async ({ page }, testInfo) => {
    await abrir(page)
    await page.getByLabel('Número do DAV ou cliente').fill('Rafael')
    await expect(page.getByTestId('n08-detalhe')).toContainText('Itens2')
    await expect(page.getByRole('grid', { name: 'DAVs de hoje sem nota' }).or(page.getByRole('listbox', { name: 'DAVs de hoje sem nota' })).getByRole('row').or(page.getByRole('option'))).toHaveCount(testInfo.project.name === 'celular' ? 1 : 2)
  })

  test('P1 · celular e tablet: tocar num DAV só escolhe, não emite', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const { importar } = await abrir(page)
    await page.getByRole('dialog').getByText('Rafael Coelho Nunes').tap()
    await expect(page.getByTestId('n08-detalhe')).toContainText('Itens2') // o DAV 004805 tem 2 itens; o 004812 tinha 7
    expect(importar).toHaveLength(0)
    await semRolagemLateral(page)
  })

  test('P1 · Esc fecha sem importar nada', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    const { importar } = await abrir(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(importar).toHaveLength(0)
  })

  test('P1 · Enter na busca emite o DAV escolhido', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    const { importar } = await abrir(page)
    await expect(page.getByLabel('Número do DAV ou cliente')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('n08-pronta')).toBeVisible()
    expect(importar).toHaveLength(1)
  })
})
