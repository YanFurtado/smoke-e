// Apoio dos testes de ponta a ponta da N05 (e da N02 quando a nota sai em contingência): a fila de contingência (REST da tabela nfce) e a
// função fiscal-transmitir são respondidas aqui. Nada vai ao banco nem à SEFAZ: nenhum dado fica na VPS.
import type { Page, Route } from '@playwright/test'
import { NOTA_CONTINGENCIA, notaRest } from '../N02/exemplo'

function responder(route: Route, corpo: unknown, status = 200) {
  const origem = route.request().headers()['origin'] ?? '*'
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': origem, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

/** Uma nota da fila como o PostgREST devolve (colunas que a N05 pede). */
export interface LinhaFila {
  id: string
  serie: number
  numero: number
  chave: string | null
  dh_emi: string
  dh_cont: string
  valor_total: number
  cstat: string | null
  xmotivo: string | null
  ambiente: number
  motivo_contingencia: string | null
}

const linha = (id: string, serie: number, numero: number, dh: string, total: number, extra: Partial<LinhaFila> = {}): LinhaFila => ({
  id,
  serie,
  numero,
  chave: `2626110000000000000065001${String(numero).padStart(9, '0')}1381933372`.slice(0, 44),
  dh_emi: dh,
  dh_cont: dh,
  valor_total: total,
  cstat: null,
  xmotivo: null,
  ambiente: 2,
  motivo_contingencia: 'SEFAZ-PE sem resposta',
  ...extra,
})

/** A fila do desenho: 4.823 (a nota que acabou de sair), 1.206 e 1.204. O banco devolve a mais antiga primeiro. */
export const FILA_REST: LinhaFila[] = [
  linha('00000000-0000-4000-8000-000000001204', 2, 1204, '2026-11-24T15:58:00-03:00', 25),
  linha('00000000-0000-4000-8000-000000001206', 2, 1206, '2026-11-24T17:20:00-03:00', 44),
  linha(NOTA_CONTINGENCIA.id, 1, 4823, '2026-11-24T17:42:51-03:00', 95),
]

/** Hora do servidor das capturas: 9 s depois da 4.823 entrar em contingência. Prazos: 23 h 59 min, 23 h 37 min e 22 h 15 min. */
export const SERVIDOR_N05 = '2026-11-24T17:43:00-03:00'

export interface RespostaFalsa {
  status: number
  corpo: unknown
}

export interface OpcoesSimularFila {
  /** Notas da fila (padrão: FILA_REST). Função: lê a fila de agora, para o teste tirar da fila o que a SEFAZ autorizou. */
  fila?: LinhaFila[] | (() => LinhaFila[])
  /** O que a função fiscal-transmitir responde por nota (padrão: autorizada). */
  transmitir?: (nfceId: string) => RespostaFalsa
}

export const AUTORIZADA_FALSA: RespostaFalsa = {
  status: 200,
  corpo: { nfce_id: '', situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260019482400' },
}

/**
 * Responde a leitura da fila e a função fiscal-transmitir. Chame ANTES de page.goto. `unica` devolve a nota lida por id (a mesma tabela,
 * outra consulta). Devolve a lista de notas transmitidas, em ordem.
 */
export async function simularFila(page: Page, o: OpcoesSimularFila = {}, unica: () => unknown = () => notaRest(NOTA_CONTINGENCIA)): Promise<{ transmitidas: () => string[] }> {
  const transmitidas: string[] = []
  const autorizadas = new Set<string>() // como o banco: a nota autorizada sai da fila
  await page.route(/\/rest\/v1\/nfce\?/, (r) => {
    const url = r.request().url()
    const fila = typeof o.fila === 'function' ? o.fila() : (o.fila ?? FILA_REST).filter((n) => !autorizadas.has(n.id))
    return responder(r, /situacao=eq\.contingencia/.test(url) ? fila : unica())
  })
  await page.route(/\/functions\/v1\/fiscal-transmitir/, (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    const id = (r.request().postDataJSON() as { nfce_id: string }).nfce_id
    transmitidas.push(id)
    const f = o.transmitir ? o.transmitir(id) : { ...AUTORIZADA_FALSA, corpo: { ...(AUTORIZADA_FALSA.corpo as object), nfce_id: id } }
    if ((f.corpo as { situacao?: string } | null)?.situacao === 'autorizada') autorizadas.add(id)
    return responder(r, f.corpo, f.status)
  })
  return { transmitidas: () => transmitidas }
}
