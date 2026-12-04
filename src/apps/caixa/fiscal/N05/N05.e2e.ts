// FS-06 · N05 Contingência offline no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade, sessão falsa: Arthur, Terminal 01).
// A fila (REST da tabela nfce), a função fiscal-emitir (a nota sai em contingência) e a função fiscal-transmitir são respondidas aqui: nada vai
// ao banco nem à SEFAZ. Hora do servidor fixada: os prazos aparecem sempre iguais (23 h 59 min, 23 h 37 min e 22 h 15 min).
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { CHAVE, NFCE_ID, NOTA_CONTINGENCIA, NOTA_PENDENTE, VENDA_ID, notaRest } from '../N02/exemplo'
import { simularDanfe } from '../N03/apoio-e2e'
import { xmlNfce } from '../N03/exemplo'
import type { NotaEmitida } from '../_comum/emissao'
import { AUTORIZADA_FALSA, FILA_REST, SERVIDOR_N05, simularFila, type LinhaFila } from './apoio-e2e'

const VITRINE_JANELA = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(`/caixa/nfce/emitindo?nfce=${NFCE_ID}&venda=${VENDA_ID}`)}`
const VITRINE_TELA = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent('/caixa/nfce/contingencia')}`
const INFO = {
  terminal: { id: 'term-pnz-01', numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
  loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
  usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
  caixa: { id: 'cx-1', aberto_em: '2026-11-24T08:00:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 },
  fundo_troco_sugerido: 150,
  aviso_meia_noite: false,
  agora: SERVIDOR_N05,
}
const IDS = FILA_REST.map((n) => n.id) // 1.204, 1.206, 4.823: a mais antiga primeiro

function responder(route: Route, corpo: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

async function preparar(page: Page) {
  await fixarHora(page, SERVIDOR_N05, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
}

/** A nota sai em contingência (fiscal-emitir) e a N02 passa o comando à N05. */
async function abrirJanela(page: Page, o: Parameters<typeof simularFila>[1] = {}) {
  await preparar(page)
  const danfe = await simularDanfe(page, { xml: xmlNfce({ ambiente: 2, contingencia: true }) })
  let nota: NotaEmitida = NOTA_PENDENTE
  const fila = await simularFila(page, o, () => notaRest(nota))
  await page.route(/\/functions\/v1\/fiscal-emitir/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    nota = NOTA_CONTINGENCIA
    return responder(r, { nfce_id: NFCE_ID, situacao: 'contingencia', serie: 1, numero: 4823, chave: CHAVE, protocolo: null, cstat: null, motivo: null, tp_emis: 9, avisos: [] })
  })
  await page.goto(VITRINE_JANELA)
  await expect(page.getByRole('dialog', { name: 'NFC-e emitida em contingência' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('n05-fila')).toBeVisible()
  return { ...fila, impressoes: danfe.impressoes }
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

async function acionar(page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }, testid: string) {
  const b = page.getByTestId(testid)
  if (testInfo.project.use.hasTouch) await b.tap()
  else await b.click()
}

test.describe('N05 · Contingência offline', () => {
  test('FS-06 · captura: a nota sai em contingência; a janela mostra a fila com o prazo de 24 h e imprime o DANFE sozinha', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { impressoes } = await abrirJanela(page)
    const janela = page.getByRole('dialog', { name: 'NFC-e emitida em contingência' })
    await expect(janela).toContainText('A SEFAZ-PE não respondeu')
    await expect(janela).toContainText('a nota saiu em contingência offline (tpEmis 9)')
    await expect(page.getByTestId('n05-nota')).toContainText('NFC-e 4.823 · série 1 · R$ 95,00')
    const fila = page.getByTestId('n05-fila')
    await expect(fila).toContainText('23 h 59 min')
    await expect(fila).toContainText('23 h 37 min')
    await expect(fila).toContainText('22 h 15 min')
    await expect(page.getByTestId('n05-prazo-regra')).toContainText('a confirmar')
    await expect.poll(impressoes).toBeGreaterThanOrEqual(1) // o DANFE sai sozinho (impressão da N02)
    await expect(page.getByTestId('n05-impressao')).toHaveAttribute('data-estado', 'impresso')
    // tablet e computador: o DANFE de verdade (o mesmo Documento da impressora) ao lado da fila; celular: só a fila
    if ((page.viewportSize()?.width ?? 0) >= 768) await expect(page.getByRole('document', { name: 'DANFE NFC-e em contingência' })).toContainText('EMITIDA EM CONTINGÊNCIA')
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N05', testInfo, { paginaInteira: false })
  })

  test('FS-06 · Transmitir agora: a SEFAZ autoriza as três, a mais antiga primeiro, e a fila esvazia', async ({ page }, testInfo) => {
    let restantes: LinhaFila[] = [...FILA_REST]
    const { transmitidas } = await abrirJanela(page, {
      fila: () => restantes,
      transmitir: (id) => {
        restantes = restantes.filter((n) => n.id !== id)
        return { ...AUTORIZADA_FALSA, corpo: { ...(AUTORIZADA_FALSA.corpo as object), nfce_id: id } }
      },
    })
    await acionar(page, testInfo, 'n05-transmitir')
    await expect(page.getByText('3 notas autorizadas pela SEFAZ')).toBeVisible()
    expect(transmitidas()).toEqual(IDS)
    await expect(page.getByText('Nenhuma nota esperando transmissão.')).toBeVisible()
    await semRolagemLateral(page)
    await acionar(page, testInfo, 'n05-continuar')
    await expect(page.getByTestId('n02-resultado')).toHaveText('NFC-e série 1 nº 4823 contingencia')
  })

  test('FS-06 · captura: a SEFAZ não responde: a rodada para na primeira nota e a fila segue dentro do prazo', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { transmitidas } = await abrirJanela(page, { transmitir: () => ({ status: 504, corpo: { erro: 'nfe-service sem resposta', codigo: 'sem_resposta' } }) })
    await acionar(page, testInfo, 'n05-transmitir')
    await expect(page.getByText('A SEFAZ ainda não respondeu')).toBeVisible()
    expect(transmitidas()).toEqual([IDS[0]])
    await expect(page.getByTestId('n05-fila')).toContainText('Sem resposta da SEFAZ')
    await semRolagemLateral(page)
    await capturarTela(page, 'N05-sem-resposta', testInfo, { paginaInteira: false })
  })

  test('FS-06 · captura: a SEFAZ recusa uma nota: cStat e motivo à vista, ela continua em contingência e o contador decide', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { transmitidas } = await abrirJanela(page, {
      transmitir: (id) =>
        id === IDS[1]
          ? { status: 200, corpo: { nfce_id: id, situacao: 'contingencia', cstat: '301', motivo: 'Rejeição: dados do emitente', protocolo: null, recusada: true } }
          : { ...AUTORIZADA_FALSA, corpo: { ...(AUTORIZADA_FALSA.corpo as object), nfce_id: id } },
    })
    await acionar(page, testInfo, 'n05-transmitir')
    await expect(page.getByText('A SEFAZ recusou a nota 1.206')).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText('fale com o contador (a confirmar')
    expect(transmitidas()).toEqual(IDS)
    await semRolagemLateral(page)
    await capturarTela(page, 'N05-recusada', testInfo, { paginaInteira: false })
  })

  test('FS-06 · captura: tela da fila (/caixa/nfce/contingencia): prazo, nota perto do fim e a emissão em contingência DESLIGADA com o motivo escrito', { tag: '@captura' }, async ({ page }, testInfo) => {
    await preparar(page)
    // 1.204 entrou às 15:58: com o servidor às 15:30 do dia seguinte faltam 28 min (vermelho)
    await fixarHora(page, '2026-11-25T15:30:00-03:00', { parado: true })
    await simularRpc(page, 'terminal_info', { ...INFO, agora: '2026-11-25T15:30:00-03:00' })
    await simularFila(page)
    await page.goto(VITRINE_TELA)
    await expect(page.getByRole('heading', { name: 'Fila de contingência' })).toBeVisible({ timeout: 15_000 })
    const fila = page.getByTestId('n05-fila')
    await expect(fila).toContainText('28 min')
    await expect(page.getByText('1 nota perto do fim do prazo ou vencida')).toBeVisible()
    await expect(page.getByText('Emissão em contingência desligada', { exact: true })).toBeVisible()
    await expect(page.getByTestId('n05-flag')).toContainText('o contador ainda não aprovou o roteiro fiscal da contingência')
    await semRolagemLateral(page)
    await capturarTela(page, 'N05-tela', testInfo, { paginaInteira: true })
  })
})
