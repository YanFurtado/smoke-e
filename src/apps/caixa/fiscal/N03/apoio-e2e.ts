// Apoio dos testes de ponta a ponta que passam pelo DANFE (N02 e N01 imprimem o DANFE sozinhos depois de autorizar, N03 e N04 mostram):
// responde a função fiscal-arquivo e o XML do "bucket", deixa o diálogo de impressão do navegador "fechar" na hora e conta as impressões.
// Nada sai do navegador de teste: nenhum dado fica no banco da VPS.
import type { Page, Route } from '@playwright/test'
import { xmlNfce } from './exemplo'

const URL_XML = 'https://storage.test/fiscal/nfce.xml'
const URL_PDF = 'https://storage.test/fiscal/danfe.pdf'

function responder(route: Route, corpo: unknown, status = 200) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': origem, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

export interface OpcoesSimularDanfe {
  /** O XML que o bucket devolve (padrão: NFC-e autorizada de homologação). */
  xml?: string
  /** A função fiscal-arquivo não acha o XML (404). */
  semXml?: boolean
}

/**
 * Prepara a página para o DANFE: fiscal-arquivo + XML no bucket, window.print que "fecha" na hora e sem compartilhamento de arquivo
 * (o aparelho do teste cai no download). Chame ANTES de page.goto. Devolve o contador de impressões (um iframe de 80 mm por impressão).
 */
export async function simularDanfe(page: Page, o: OpcoesSimularDanfe = {}): Promise<{ impressoes: () => number; pedidosDeArquivo: () => string[] }> {
  let quadros = 0
  const pedidos: string[] = []
  page.on('frameattached', () => void quadros++)
  await page.addInitScript(() => {
    Window.prototype.print = function (this: Window) {
      setTimeout(() => this.dispatchEvent(new Event('afterprint')), 0)
    }
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true })
    Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true })
  })
  await page.route(/\/functions\/v1\/fiscal-arquivo/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    const tipo = (r.request().postDataJSON() as { tipo?: string } | null)?.tipo ?? 'xml'
    pedidos.push(tipo)
    if (o.semXml) return responder(r, { erro: 'Esta NFC-e ainda não tem XML guardado' }, 404)
    return responder(r, { url: tipo === 'danfe' ? URL_PDF : URL_XML, expira_em_segundos: 120 })
  })
  await page.route(URL_XML, (r) =>
    r.fulfill({ status: 200, contentType: 'application/xml', headers: { 'access-control-allow-origin': r.request().headers()['origin'] ?? '*' }, body: o.xml ?? xmlNfce({ ambiente: 2 }) }),
  )
  return { impressoes: () => quadros, pedidosDeArquivo: () => pedidos }
}
