// FS-01 · N02 Emitindo e autorizada no navegador (390, 1180, 1440), pela vitrine do caixa (moldura de verdade, sessão falsa: Arthur,
// Terminal 01). A leitura da NFC-e (REST) e a função fiscal-emitir são respondidas aqui: nenhum dado fica no banco.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { notaRest as notaRestN07 } from '../N07/exemplo'
import { CHAVE, NFCE_ID, NOTA_AUTORIZADA, NOTA_CONTINGENCIA, NOTA_PENDENTE, VENDA_ID, notaRest } from './exemplo'
import type { NotaEmitida } from '../_comum/emissao'
import { simularDanfe } from '../N03/apoio-e2e'
import { xmlNfce } from '../N03/exemplo'
import { FILA_REST } from '../N05/apoio-e2e'

const SERVIDOR = '2026-11-24T17:42:40-03:00'
const VITRINE = `/src/apps/caixa/_moldura/vitrine/index.html?url=${encodeURIComponent(`/caixa/nfce/emitindo?nfce=${NFCE_ID}&venda=${VENDA_ID}`)}`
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

/** A nota como o PostgREST devolve para a N02 e para a N07 (que lê a mesma tabela com outras colunas). */
function restDaNota(n: NotaEmitida) {
  const n07 = notaRestN07()
  return { ...notaRest(n), atualizado_em: '2026-11-24T17:42:52-03:00', venda: { ...notaRest(n).venda, itens: n07.venda.itens } }
}

interface Cenario {
  /** Resposta da função fiscal-emitir e a nota que o banco passa a ter depois dela. */
  funcao: { status: number; corpo: unknown }
  depois: NotaEmitida
  /** Segura a resposta da função até o teste liberar (para ver "Emitindo"). */
  segurar?: boolean
}

async function abrir(page: Page, c: Cenario) {
  await fixarHora(page, SERVIDOR, { parado: true })
  await simularRpc(page, 'terminal_info', INFO)
  // Autorizada ou em contingência, a N02 imprime o DANFE sozinha (encaixe da N03): o XML do bucket e a impressão do navegador são simulados
  const danfe = await simularDanfe(page, { xml: xmlNfce({ ambiente: 2, contingencia: c.depois.situacao === 'contingencia' }) })
  let nota: NotaEmitida = NOTA_PENDENTE
  // a mesma tabela: a leitura da nota por id (objeto) e a fila de contingência da N05 (lista)
  await page.route(/\/rest\/v1\/nfce\?/, (r) => responder(r, /situacao=eq\.contingencia/.test(r.request().url()) ? FILA_REST : restDaNota(nota)))
  const emissoes: unknown[] = []
  let liberar: () => void = () => undefined
  const parada = new Promise<void>((resolver) => (liberar = resolver))
  await page.route(/\/functions\/v1\/fiscal-emitir/, async (r) => {
    if (r.request().method() === 'OPTIONS') return responder(r, 'ok')
    emissoes.push(r.request().postDataJSON())
    if (c.segurar) await parada
    nota = c.depois // a função grava a situação no banco antes de responder
    return responder(r, c.funcao.corpo, c.funcao.status)
  })
  await page.goto(VITRINE)
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 15_000 })
  return { emissoes, liberar, impressoes: danfe.impressoes }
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

const AUTORIZADA = { nfce_id: NFCE_ID, situacao: 'autorizada', serie: 1, numero: 4823, chave: CHAVE, protocolo: '126260019482317', cstat: '100', motivo: 'Autorizado o uso da NF-e', danfe_path: NOTA_AUTORIZADA.danfePath }

test.describe('N02 · Emitindo e autorizada', () => {
  test('FS-01 · captura: emitindo (a SEFAZ ainda não respondeu)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { emissoes, liberar } = await abrir(page, { funcao: { status: 200, corpo: AUTORIZADA }, depois: NOTA_AUTORIZADA, segurar: true })
    await expect(page.getByRole('dialog', { name: 'Emitindo NFC-e' })).toBeVisible()
    await expect(page.getByTestId('n02-nota')).toContainText('NFC-e 4.823 · série 1')
    await expect(page.getByTestId('n02-passo-envio')).toHaveAttribute('data-estado', 'andando')
    expect(emissoes).toEqual([{ nfce_id: NFCE_ID }])
    await semRolagemLateral(page)
    await capturarTela(page, 'N02-emitindo', testInfo, { paginaInteira: false })
    liberar()
    await expect(page.getByRole('dialog', { name: 'NFC-e autorizada' })).toBeVisible()
  })

  test('FS-01 · captura: autorizada com protocolo e chave; chamou fiscal-emitir uma vez; Concluir fecha', { tag: '@captura' }, async ({ page }, testInfo) => {
    const { emissoes, impressoes } = await abrir(page, { funcao: { status: 200, corpo: AUTORIZADA }, depois: NOTA_AUTORIZADA })
    await expect(page.getByRole('dialog', { name: 'NFC-e autorizada' })).toBeVisible()
    // FS-01: "DANFE 80 mm impresso sozinho após autorizar" (uma impressão, sem o operador pedir)
    await expect.poll(impressoes).toBe(1)
    await expect(page.getByTestId('n02-passo-resposta')).toContainText('Protocolo 126260019482317 · 17:42:53')
    await expect(page.getByTestId('n02-chave')).toContainText('2626 1100 0000 0000 0000 6500 1000 0048 2313 8193 3372')
    await expect(page.getByText('Homologação · sem valor fiscal')).toBeVisible()
    expect(emissoes).toHaveLength(1)
    await semRolagemLateral(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await capturarTela(page, 'N02', testInfo, { paginaInteira: false })
    await tocarOuClicar(page, testInfo, /Concluir/)
    await expect(page.getByTestId('n02-resultado')).toHaveText('NFC-e série 1 nº 4823 autorizada')
  })

  test('FS-06 · captura: contingência', { tag: '@captura' }, async ({ page }, testInfo) => {
    await abrir(page, { funcao: { status: 200, corpo: { ...AUTORIZADA, situacao: 'contingencia' } }, depois: NOTA_CONTINGENCIA })
    await expect(page.getByRole('dialog', { name: 'NFC-e emitida em contingência' })).toBeVisible()
    // a N05 assume a janela quando a nota sai em contingência (fila, prazo de 24 h, Transmitir agora): os detalhes estão na N05.e2e
    await expect(page.getByText('A SEFAZ-PE não respondeu')).toBeVisible()
    await expect(page.getByText('a nota saiu em contingência offline (tpEmis 9)')).toBeVisible()
    await expect(page.getByTestId('n05-fila')).toBeVisible()
    await semRolagemLateral(page)
    await capturarTela(page, 'N02-contingencia', testInfo, { paginaInteira: false })
  })

  test('P15 · sem certificado: a N07 abre com o motivo no alto e Voltar à venda deixa a venda aguardando', async ({ page }, testInfo) => {
    await abrir(page, {
      funcao: { status: 422, corpo: { erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado: HOST › Fiscal'], codigo: 'sem_certificado' } },
      depois: NOTA_PENDENTE,
    })
    await expect(page.getByRole('dialog', { name: /SEFAZ/ })).toBeVisible()
    await expect(page.getByText('emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal')).toBeVisible()
    await semRolagemLateral(page)
    await capturarTela(page, 'N02-sem-certificado', testInfo, { paginaInteira: false })
    await tocarOuClicar(page, testInfo, /Voltar à venda/)
    await expect(page.getByTestId('n02-resultado')).toHaveText('Fechou: aguardando')
  })

  test('FS-01 · a SEFAZ não respondeu (504): a N07 manda consultar antes de emitir de novo', async ({ page }, testInfo) => {
    await abrir(page, {
      funcao: { status: 504, corpo: { nfce_id: NFCE_ID, situacao: 'sem_resposta', chave: CHAVE, motivo: 'serviço fiscal sem resposta' } },
      depois: { ...NOTA_PENDENTE, chave: CHAVE, xmotivo: 'serviço fiscal sem resposta' },
    })
    const n07 = page.getByRole('dialog', { name: 'NFC-e sem resposta da SEFAZ' })
    await expect(n07).toBeVisible()
    await expect(n07.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeVisible()
    await expect(n07.getByRole('button', { name: 'Emitir de novo' })).toHaveCount(0)
    await semRolagemLateral(page)
  })

  test('FS-01 · Enter conclui a nota autorizada', async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.hasTouch, 'teclado só no computador')
    await abrir(page, { funcao: { status: 200, corpo: AUTORIZADA }, depois: NOTA_AUTORIZADA })
    await expect(page.getByRole('dialog', { name: 'NFC-e autorizada' })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('n02-resultado')).toHaveText('NFC-e série 1 nº 4823 autorizada')
  })
})
