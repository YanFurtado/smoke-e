// FS-01 · N01 Venda no cupom fiscal no navegador (390, 1180, 1440), pela vitrine do caixa (moldura e D04 de verdade, sessão falsa de Arthur,
// Terminal 01). O banco da venda é o servidor em memória da D04; a NFC-e (REST), proxima_nfce, definir_cpf_nota e a função fiscal-emitir são
// respondidas aqui: nenhum dado fica no banco da VPS.
import type { Page, Route } from '@playwright/test'
import { test, expect, capturarTela, fixarHora, simularRpc } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, type ServidorFalso } from '../../venda/D04/servidor-falso'
import { ligarServidor, SERVIDOR, termId, vitrine } from '../../venda/D04/ligar-servidor'
import type { NotaEmitida } from '../_comum/emissao'
import { notaRest as notaRestN07 } from '../N07/exemplo'
import { CHAVE, NOTA_AUTORIZADA, NOTA_CONTINGENCIA, NOTA_PENDENTE, notaRest } from '../N02/exemplo'
import { simularDanfe } from '../N03/apoio-e2e'
import { FILA_REST } from '../N05/apoio-e2e'
import { xmlNfce } from '../N03/exemplo'

const cupom = (page: Page) => page.getByRole('region', { name: /Cupom fiscal/ })
const faixa = (page: Page) => page.getByTestId('n01-faixa')
const janela = (page: Page) => page.getByRole('dialog', { name: 'Formas de pagamento' })

function responder(route: Route, corpo: unknown, status = 200) {
  const h = route.request().headers()
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': h['origin'] ?? '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' },
    body: JSON.stringify(corpo),
  })
}

interface LinhaLista {
  id: string
  venda_id: string
  serie: number
  numero: number
  situacao: string
  chave: string | null
  cstat: string | null
  xmotivo: string | null
  valor_total: number
  atualizado_em: string
  venda: { situacao: string; terminal_id: string; cliente: { nome: string } | null }
}

/** Duas vendas que já estavam aguardando a SEFAZ quando o caixa abriu (não estão no servidor em memória da D04). */
const ANTIGAS: LinhaLista[] = [
  {
    id: 'nfce-4820',
    venda_id: 'venda-4820',
    serie: 1,
    numero: 4820,
    situacao: 'pendente',
    chave: null,
    cstat: null,
    xmotivo: null,
    valor_total: 95,
    atualizado_em: '2026-12-01T09:05:00-03:00',
    venda: { situacao: 'aguardando_autorizacao', terminal_id: termId(1), cliente: null },
  },
  {
    id: 'nfce-4821',
    venda_id: 'venda-4821',
    serie: 1,
    numero: 4821,
    situacao: 'rejeitada',
    chave: CHAVE,
    cstat: '778',
    xmotivo: 'Rejeição: Informado NCM inexistente [nItem:005]',
    valor_total: 40,
    atualizado_em: '2026-12-01T09:09:00-03:00',
    venda: { situacao: 'aguardando_autorizacao', terminal_id: termId(1), cliente: { nome: 'Mariana Albuquerque' } },
  },
]

interface Cenario {
  srv: ServidorFalso
  /** Vendas aguardando que já existiam (a lista da faixa e a retomada). */
  antigas?: LinhaLista[]
  /** Resposta da função fiscal-emitir e a nota que o banco passa a ter depois dela. */
  funcao?: { status: number; corpo: unknown; depois: NotaEmitida }
}

/** Liga a página: servidor da venda, proxima_nfce, definir_cpf_nota, a NFC-e (lista e leitura) e fiscal-emitir. */
async function ligar(page: Page, c: Cenario) {
  await ligarServidor(page, c.srv)
  await fixarHora(page, SERVIDOR, { parado: true })
  // Autorizada ou em contingência, a N02 imprime o DANFE sozinha (encaixe da N03): o XML do bucket e a impressão são simulados
  await simularDanfe(page, { xml: xmlNfce({ ambiente: 2, contingencia: c.funcao?.depois.situacao === 'contingencia' }) })
  await simularRpc(page, 'proxima_nfce', [{ serie: 1, numero: 4823 }])
  const cpfs: unknown[] = []
  await simularRpc(page, 'definir_cpf_nota', (corpo) => (cpfs.push(corpo), null))
  const notas = new Map<string, NotaEmitida>()
  const resolvidas = new Set<string>()
  const emissoes: { nfce_id?: string }[] = []
  const idDaUrl = (url: string) => (new URL(url).searchParams.get('id') ?? '').replace(/^eq\./, '')
  const notaDe = (id: string): NotaEmitida =>
    notas.get(id) ?? { ...NOTA_PENDENTE, id, vendaId: `venda-${id}`, numero: Number(id.replace(/\D/g, '')) || 4823, valorTotal: 35 }

  await page.route(/\/rest\/v1\/nfce\?/, (route) => {
    if (route.request().method() === 'OPTIONS') return responder(route, 'ok')
    const select = new URL(route.request().url()).searchParams.get('select') ?? ''
    // a fila de contingência da N05 (a nota que sai em contingência abre a janela dela): lista, não objeto
    if (/situacao=eq\.contingencia/.test(route.request().url())) return responder(route, FILA_REST)
    if (select.includes('!inner')) {
      // listarAguardando: as vendas aguardando que o servidor em memória fechou como NFC-e + as antigas
      const novas: LinhaLista[] = c.srv.vendas
        .filter((v) => v.tipo === 'nfce' && v.situacao === 'aguardando_autorizacao')
        .map((v) => {
          const n = notaDe(`nfce-${v.numero}`)
          return {
            id: n.id,
            venda_id: v.id,
            serie: 1,
            numero: v.numero!,
            situacao: n.situacao,
            chave: n.chave,
            cstat: n.cstat,
            xmotivo: n.xmotivo,
            valor_total: 35,
            atualizado_em: '2026-12-01T10:11:00-03:00',
            venda: { situacao: 'aguardando_autorizacao', terminal_id: v.terminal_id, cliente: null },
          }
        })
      const linhas = [...(c.antigas ?? []), ...novas].filter((l) => !resolvidas.has(l.id)).map((l) => ({ ...l, ...pick(notas.get(l.id)) }))
      return responder(route, linhas)
    }
    const id = idDaUrl(route.request().url())
    const antiga = (c.antigas ?? []).find((l) => l.id === id)
    const base = antiga ? { ...notaDe(id), situacao: antiga.situacao, chave: antiga.chave, cstat: antiga.cstat, xmotivo: antiga.xmotivo, valorTotal: antiga.valor_total, vendaId: antiga.venda_id } : notaDe(id)
    const n07 = notaRestN07()
    const nota = notas.get(id) ?? base
    return responder(route, { ...notaRest(nota), atualizado_em: '2026-12-01T10:11:00-03:00', venda: { ...notaRest(nota).venda, itens: n07.venda.itens } })
  })
  await page.route(/\/functions\/v1\/fiscal-emitir/, (route) => {
    if (route.request().method() === 'OPTIONS') return responder(route, 'ok')
    const corpo = route.request().postDataJSON() as { nfce_id: string }
    emissoes.push(corpo)
    const f = c.funcao ?? { status: 200, corpo: { nfce_id: corpo.nfce_id, situacao: 'autorizada' }, depois: NOTA_AUTORIZADA }
    const antes = notaDe(corpo.nfce_id)
    const depois: NotaEmitida = { ...f.depois, id: antes.id, vendaId: antes.vendaId, numero: antes.numero, valorTotal: antes.valorTotal }
    notas.set(corpo.nfce_id, depois)
    if (depois.situacao === 'autorizada' || depois.situacao === 'contingencia') resolvidas.add(corpo.nfce_id)
    return responder(route, { ...(f.corpo as object), nfce_id: corpo.nfce_id, numero: antes.numero }, f.status)
  })
  return { cpfs, emissoes, notas }
}

/** O que a lista mostra da nota que mudou de situação depois de uma emissão (o resto da linha não muda). */
function pick(n: NotaEmitida | undefined) {
  return n ? { situacao: n.situacao, chave: n.chave, cstat: n.cstat, xmotivo: n.xmotivo } : {}
}

/** As duas vendas da prévia do FigCraft, mas no cupom fiscal: Venda 1 · Mariana (7 itens, R$ 100,00) e Venda 2 (2 itens, R$ 23,00). */
function vendasDaPreviaNfce(srv: ServidorFalso) {
  const nova = (itens: [string, number][]) => {
    const id = srv.abrirVenda(termId(1), 'nfce')
    for (const [p, q] of itens) srv.lancar(id, p, q)
    return id
  }
  const v1 = nova([
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
  srv.definirCliente(v1, { id: 'c1', nome: 'Mariana Albuquerque', documento: '123.456.789-09' })
  nova([
    ['p-6264', 1],
    ['p-5514', 1],
  ])
  return v1
}

/** Venda de R$ 35,00 (2 × 6264 + 1 × 7702) no cupom fiscal. */
function venda35(srv: ServidorFalso) {
  const id = srv.abrirVenda(termId(1), 'nfce')
  srv.lancar(id, 'p-6264', 2)
  srv.lancar(id, 'p-7702', 1)
  return id
}

async function semRolagemLateral(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }))
  expect(l.doc).toBeLessThanOrEqual(l.janela)
}

async function abrirPagamento(page: Page, comToque: boolean) {
  await expect(async () => {
    if (comToque) await page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true }).first().click()
    else await page.keyboard.press('F3')
    await expect(janela(page)).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await expect(janela(page).getByRole('option', { name: 'Dinheiro' })).toBeAttached()
}

async function pagarEmDinheiro(page: Page, valor: string, comToque: boolean) {
  await abrirPagamento(page, comToque)
  await janela(page).getByRole('combobox', { name: 'Forma' }).selectOption({ label: 'Dinheiro' })
  await janela(page).getByRole('textbox', { name: 'Valor' }).fill(valor)
  await janela(page).getByRole('button', { name: 'Ok', exact: true }).click()
  await janela(page).getByRole('button', { name: /Finalizar/ }).click()
}

const tocarOuClicar = async (page: Page, testInfo: { project: { use: { hasTouch?: boolean } } }, nome: RegExp | string, dentro?: ReturnType<Page['getByRole']>) => {
  const b = (dentro ?? page.getByRole('dialog')).getByRole('button', { name: nome }).last()
  if (testInfo.project.use.hasTouch) await b.tap()
  else await b.click()
}

const AUTORIZADA = { situacao: 'autorizada', serie: 1, chave: CHAVE, protocolo: '126260019482317', cstat: '100', motivo: 'Autorizado o uso da NF-e', danfe_path: NOTA_AUTORIZADA.danfePath }

test.describe('N01 · Venda no cupom fiscal', () => {
  test('FS-01 · captura: cupom fiscal com a série e o próximo número, CPF do cliente na nota e botão "Finalizar e emitir a NFC-e"', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPreviaNfce(srv)
    await ligar(page, { srv })
    await page.goto(vitrine('/caixa/nfce'))
    await page.getByRole('tablist', { name: 'Vendas abertas' }).getByRole('tab', { name: /Venda 1/ }).click()
    await expect(cupom(page)).toContainText('Mariana Albuquerque')
    await expect(page.getByRole('region', { name: 'Cupom fiscal · próxima série 1 · nº 4.823' })).toBeVisible()
    await expect(cupom(page)).toContainText('CPF na nota 123.456.789-09')
    await expect(faixa(page).getByRole('button', { name: /CPF na nota 123\.456\.789-09/ })).toBeVisible()
    if (testInfo.project.name === 'celular') await expect(page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true })).toBeVisible()
    else await expect(page.getByRole('button', { name: /Formas de pagamento/ })).toContainText('Finalizar e emitir a NFC-e')
    await semRolagemLateral(page)
    await page.getByRole('textbox', { name: 'Buscar produto' }).focus()
    await capturarTela(page, 'N01', testInfo)
  })

  test('FS-01 · captura: CPF na nota sem cadastro (janela com o documento digitado)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPreviaNfce(srv)
    await ligar(page, { srv })
    await page.goto(vitrine('/caixa/nfce'))
    await page.getByRole('tablist', { name: 'Vendas abertas' }).getByRole('tab', { name: /Venda 2/ }).click()
    await expect(cupom(page)).toContainText('Consumidor não identificado')
    await faixa(page).getByRole('button', { name: 'CPF na nota' }).click()
    const j = page.getByRole('dialog', { name: 'CPF na nota' })
    await expect(j).toBeVisible()
    await j.getByRole('textbox', { name: 'CPF do consumidor' }).fill('12345678909')
    await expect(j.getByRole('textbox', { name: 'CPF do consumidor' })).toHaveValue('123.456.789-09')
    await expect(j.getByRole('button', { name: /Pôr na nota/ })).toBeEnabled()
    await semRolagemLateral(page)
    await capturarTela(page, 'N01-cpf', testInfo, { paginaInteira: false })
  })

  test('FS-01 · CPF na nota: grava na venda (definir_cpf_nota) e aparece no cupom', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    venda35(srv)
    const { cpfs } = await ligar(page, { srv })
    await page.goto(vitrine('/caixa/nfce'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await faixa(page).getByRole('button', { name: 'CPF na nota' }).click()
    const j = page.getByRole('dialog', { name: 'CPF na nota' })
    await j.getByRole('textbox', { name: 'CPF do consumidor' }).fill('12345678900')
    await expect(j.getByText('CPF inválido: confira os números')).toBeVisible()
    await expect(j.getByRole('button', { name: /Pôr na nota/ })).toBeDisabled()
    await j.getByRole('textbox', { name: 'CPF do consumidor' }).fill('12345678909')
    await tocarOuClicar(page, testInfo, /Pôr na nota/)
    await expect(page.getByRole('dialog', { name: 'CPF na nota' })).toHaveCount(0)
    expect(cpfs).toEqual([{ p_venda_id: srv.vendasAbertas(termId(1), 'nfce')[0].id, p_documento: '12345678909' }])
  })

  test('FS-01 · finalizar abre a N02 no lugar da D10: autorizada, Concluir volta à venda com o número e o troco', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    venda35(srv)
    const { emissoes } = await ligar(page, { srv, funcao: { status: 200, corpo: AUTORIZADA, depois: NOTA_AUTORIZADA } })
    await page.goto(vitrine('/caixa/nfce'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await pagarEmDinheiro(page, '50', !!testInfo.project.use.hasTouch)
    const autorizada = page.getByRole('dialog', { name: 'NFC-e autorizada' })
    await expect(autorizada).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('document', { name: 'Cupom DAV' })).toHaveCount(0)
    expect(emissoes).toEqual([{ nfce_id: 'nfce-1' }])
    await semRolagemLateral(page)
    await tocarOuClicar(page, testInfo, /Concluir/)
    await expect(page.getByText('NFC-e 1/1 autorizada · troco R$ 15,00')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // a venda fechou: a tela fica pronta para o próximo cupom, sem aviso de venda aguardando
    await expect(page.getByText(/aguardando a SEFAZ/)).toHaveCount(0)
    expect(emissoes).toHaveLength(1)
  })

  test('FS-06 · contingência: o aviso diz "emitida em contingência" e que a SEFAZ ainda não autorizou', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    venda35(srv)
    await ligar(page, { srv, funcao: { status: 200, corpo: { ...AUTORIZADA, situacao: 'contingencia' }, depois: NOTA_CONTINGENCIA } })
    await page.goto(vitrine('/caixa/nfce'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await pagarEmDinheiro(page, '35', !!testInfo.project.use.hasTouch)
    await expect(page.getByRole('dialog', { name: 'NFC-e emitida em contingência' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('n05-fila')).toBeVisible() // a N05 assume a janela: fila, prazo de 24 h e Transmitir agora
    await tocarOuClicar(page, testInfo, /Continuar/)
    await expect(page.getByText('NFC-e 1/1 emitida em contingência')).toBeVisible()
    await expect(page.getByText('A SEFAZ ainda não autorizou esta nota')).toBeVisible()
  })

  test('P15 · sem certificado: a N07 abre, Voltar à venda deixa a venda aguardando e a faixa mostra onde retomar', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    venda35(srv)
    await ligar(page, {
      srv,
      funcao: { status: 422, corpo: { erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado: HOST › Fiscal'], codigo: 'sem_certificado' }, depois: NOTA_PENDENTE },
    })
    await page.goto(vitrine('/caixa/nfce'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await pagarEmDinheiro(page, '35', !!testInfo.project.use.hasTouch)
    await expect(page.getByText('emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal')).toBeVisible({ timeout: 15_000 })
    await tocarOuClicar(page, testInfo, /Voltar à venda/)
    await expect(page.getByText('NFC-e 1/1 finalizada · aguardando autorização')).toBeVisible()
    await expect(faixa(page).getByText('1 venda aguardando a SEFAZ')).toBeVisible()
  })

  test('FS-01 · captura: vendas aguardando a SEFAZ (a faixa e a lista com Retomar)', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPreviaNfce(srv)
    await ligar(page, { srv, antigas: ANTIGAS })
    await page.goto(vitrine('/caixa/nfce'))
    await page.getByRole('tablist', { name: 'Vendas abertas' }).getByRole('tab', { name: /Venda 1/ }).click()
    await expect(faixa(page).getByText('2 vendas aguardando a SEFAZ')).toBeVisible()
    await faixa(page).getByRole('button', { name: 'Ver' }).click()
    const lista = page.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })
    await expect(lista.getByTestId('n01-pendente')).toHaveCount(2)
    await expect(lista).toContainText('Ainda não enviada à SEFAZ')
    await expect(lista).toContainText('Rejeitada pela SEFAZ · 778')
    await semRolagemLateral(page)
    await capturarTela(page, 'N01-aguardando', testInfo, { paginaInteira: false })
  })

  test('P15 · Retomar uma venda aguardando: a N02 emite essa nota, a lista se atualiza e o aviso traz o número', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    const { emissoes } = await ligar(page, { srv, antigas: [ANTIGAS[0]], funcao: { status: 200, corpo: AUTORIZADA, depois: NOTA_AUTORIZADA } })
    await page.goto(vitrine('/caixa/nfce'))
    await expect(faixa(page).getByText('1 venda aguardando a SEFAZ')).toBeVisible()
    await faixa(page).getByRole('button', { name: 'Ver' }).click()
    const lista = page.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })
    await expect(lista).toContainText('NFC-e 1 · 4.820')
    await tocarOuClicar(page, testInfo, 'Retomar', lista)
    await expect(page.getByRole('dialog', { name: 'NFC-e autorizada' })).toBeVisible({ timeout: 15_000 })
    expect(emissoes).toEqual([{ nfce_id: 'nfce-4820' }])
    await tocarOuClicar(page, testInfo, /Concluir/)
    await expect(page.getByText('NFC-e 1/4820 autorizada')).toBeVisible()
    await expect(page.getByText(/aguardando a SEFAZ/)).toHaveCount(0)
  })

  test('P15 · Retomar uma venda rejeitada não emite de novo sozinha: a N07 abre com o motivo da SEFAZ', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    const { emissoes } = await ligar(page, { srv, antigas: [ANTIGAS[1]] })
    await page.goto(vitrine('/caixa/nfce'))
    await faixa(page).getByRole('button', { name: 'Ver' }).click()
    await tocarOuClicar(page, testInfo, 'Retomar', page.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' }))
    await expect(page.getByRole('dialog', { name: /SEFAZ/ })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/NCM inexistente/).first()).toBeVisible()
    expect(emissoes).toHaveLength(0)
    await semRolagemLateral(page)
  })
})
