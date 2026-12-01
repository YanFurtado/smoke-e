// D04 · Venda em andamento no navegador (Playwright), nos três tamanhos, pela vitrine do caixa (moldura e
// telas de verdade, sessão falsa de Arthur na PNZ). O banco é um servidor em memória no processo do teste
// (servidor-falso.ts) atrás das RPCs simuladas, e o tempo real é um Realtime falso no WebSocket do Supabase:
// os dois terminais dividem o mesmo estado, como no banco. Nada vai ao Supabase da VPS.
import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect, capturarTela, fixarHora } from '../../../../../tests/e2e/utilitarios/teste'
import { criarServidorFalso, ErroFalso, type ServidorFalso } from './servidor-falso'
import { buscaFalsa, fichaDe } from '@/apps/caixa/clientes/D13/dados-teste'

const SERVIDOR = '2026-12-01T10:12:00-03:00'
const vitrine = (url: string, terminal = 1) =>
  `/src/apps/caixa/_moldura/vitrine/index.html?caixa=aberto&terminal=${terminal}&url=${encodeURIComponent(url)}`
const termId = (n: number) => `term-pnz-${String(n).padStart(2, '0')}`

type Corpo = Record<string, unknown>

/** Liga a página ao servidor em memória: RPCs de venda (recusa de regra = 400 do PostgREST) e o Realtime. */
async function ligarServidor(page: Page, srv: ServidorFalso) {
  const tratadores = new Map<string, (c: Corpo) => unknown>()
  const rpc = async (nome: string, fn: (c: Corpo) => unknown) => void tratadores.set(nome, fn)
  await page.route(
    (url) => {
      const m = /\/rest\/v1\/rpc\/([^/?#]+)/.exec(url.pathname)
      return !!m && tratadores.has(m[1])
    },
    async (route) => {
      const req = route.request()
      const h = req.headers()
      const cors = {
        'access-control-allow-origin': h['origin'] ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'POST,OPTIONS',
        'access-control-allow-headers': h['access-control-request-headers'] ?? '*',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const nome = /\/rest\/v1\/rpc\/([^/?#]+)/.exec(new URL(req.url()).pathname)![1]
      let corpo: Corpo = {}
      try {
        corpo = (req.postDataJSON() ?? {}) as Corpo
      } catch {
        /* sem corpo */
      }
      try {
        const r = tratadores.get(nome)!(corpo)
        return route.fulfill({ status: 200, headers: cors, json: r === undefined ? null : r })
      } catch (e) {
        if (!(e instanceof ErroFalso)) throw e
        return route.fulfill({ status: 400, headers: cors, json: { code: 'P0001', message: e.message, hint: e.codigo, details: null } })
      }
    },
  )
  await rpc('vendas_abertas', (c) => srv.vendasAbertas(String(c.p_terminal_id), c.p_tipo as 'dav'))
  await rpc('venda_detalhe', (c) => srv.detalhe(String(c.p_venda_id)))
  await rpc('abrir_venda', (c) => srv.abrirVenda(String(c.p_terminal_id), c.p_tipo as 'dav'))
  await rpc('buscar_produtos', (c) => srv.buscar(String(c.p_texto)))
  await rpc('lancar_item', (c) => [srv.lancar(String(c.p_venda_id), String(c.p_produto_id), Number(c.p_quantidade ?? 1))])
  await rpc('cancelar_item', (c) => srv.cancelarItem(String(c.p_item_id)))
  await rpc('cancelar_venda_aberta', (c) => srv.cancelarCupom(String(c.p_venda_id)))
  // D20 (Sangria e Suprimento pelo F11): caixa aberto do terminal e o dinheiro na gaveta
  await rpc('terminal_info', (c) => ({
    terminal: { id: String(c.p_terminal_id), numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
    loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
    usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
    caixa: { id: 'cx-1', aberto_em: '2026-12-01T07:58:00-03:00', usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 200 },
    fundo_troco_sugerido: 200,
    aviso_meia_noite: false,
    agora: SERVIDOR,
  }))
  await rpc('resumo_caixa', () => ({ dinheiro_gaveta: 300 }))
  await rpc('buscar_clientes', (c) => buscaFalsa(String(c.p_texto ?? '')))
  await rpc('ficha_cliente', (c) => fichaDe(String(c.p_cliente_id)))
  await rpc('definir_cliente_venda', (c) => {
    const ficha = c.p_cliente_id ? fichaDe(String(c.p_cliente_id)) : null
    srv.definirCliente(String(c.p_venda_id), ficha ? { id: ficha.id, nome: ficha.nome, documento: ficha.documento } : null)
  })
  await realtimeFalso(page, srv)
}

/** Realtime do Supabase (protocolo Phoenix 2.0.0: [join_ref, ref, topic, event, payload]) com as mudanças do servidor em memória. */
async function realtimeFalso(page: Page, srv: ServidorFalso) {
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws: WebSocketRoute) => {
    const canais = new Map<string, { joinRef: string; bindings: { id: number; table: string }[] }>()
    let seq = 1
    const enviar = (m: unknown[]) => ws.send(JSON.stringify(m))
    ws.onMessage((bruto) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(bruto)) as [string, string, string, string, Corpo]
      if (event === 'phx_join') {
        const pedidos = ((payload.config as Corpo)?.postgres_changes as Corpo[]) ?? []
        const bindings = pedidos.map((p) => ({ ...p, id: seq++ }) as Corpo & { id: number })
        canais.set(topic, { joinRef, bindings: bindings.map((b) => ({ id: b.id, table: String(b.table) })) })
        enviar([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: bindings } }])
        return
      }
      if (event === 'phx_leave') canais.delete(topic)
      if (ref) enviar([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
    })
    const desligar = srv.assinar((m) => {
      for (const [topic, canal] of canais) {
        const ids = canal.bindings.filter((b) => b.table === m.tabela).map((b) => b.id)
        if (!ids.length) continue
        const record = m.tabela === 'vendas' ? m.venda : { venda_id: m.venda.id, loja_id: m.venda.loja_id }
        const columns = Object.keys(record).map((name) => ({ name, type: 'text' }))
        enviar([canal.joinRef, null, topic, 'postgres_changes', {
          ids,
          data: { type: 'UPDATE', schema: 'public', table: m.tabela, commit_timestamp: new Date().toISOString(), columns, record, old_record: record, errors: null },
        }])
      }
    })
    ws.onClose(() => desligar())
  })
}

/** Venda do terminal com os itens dados ([produto, quantidade]). */
function vendaCom(srv: ServidorFalso, itens: [string, number][], terminal = 1) {
  const id = srv.abrirVenda(termId(terminal))
  for (const [p, q] of itens) srv.lancar(id, p, q)
  return id
}

/** As duas vendas das prévias do FigCraft: Venda 1 · Mariana (7 itens, R$ 100,00) e Venda 2 (2 itens, R$ 23,00). */
function vendasDaPrevia(srv: ServidorFalso) {
  const v1 = vendaCom(srv, [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ])
  srv.definirCliente(v1, { id: 'c1', nome: 'Mariana Albuquerque', documento: '123.456.789-09' })
  vendaCom(srv, [
    ['p-6264', 1],
    ['p-5514', 1],
  ])
}

const barra = (page: Page) => page.getByRole('tablist', { name: 'Vendas abertas' })
const cupom = (page: Page) => page.getByRole('region', { name: 'Cupom' })
/** Digita na barra da venda (o 1º caractere abre a busca D03) e aperta Enter na hora, como o leitor: código exato lança sem esperar a lista. */
async function lancarPelaBusca(page: Page, texto: string) {
  await page.keyboard.type(texto)
  await page.keyboard.press('Enter')
}
const tocarOuClicar = async (page: Page, alvo: ReturnType<Page['locator']>, toque: boolean) => (toque ? alvo.tap() : alvo.click())

test.describe('D04 · Venda em andamento', () => {
  test('VE-03 · captura da D04', { tag: '@captura' }, async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR, { parado: true })
    await page.goto(vitrine('/caixa/venda'))
    await tocarOuClicar(page, barra(page).getByRole('tab', { name: /Venda 1/ }), !!testInfo.project.use.hasTouch)
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await expect(cupom(page)).toContainText('Mariana Albuquerque')
    await expect(page.getByRole('contentinfo').getByRole('status').filter({ visible: true }).first())
      .toHaveText('Servidor conectado', { timeout: 15_000 })
      .catch(() => {}) // celular não tem rodapé
    await page.getByRole('textbox', { name: 'Buscar produto' }).focus()
    await capturarTela(page, 'D04', testInfo)
  })

  test('VE-03 · cupom: sem código de barras, último item destacado, Último item, Qtde itens e TOTAL', async ({ page }, testInfo) => {
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await tocarOuClicar(page, barra(page).getByRole('tab', { name: /Venda 1/ }), !!testInfo.project.use.hasTouch)
    const linhas = cupom(page).getByRole('listitem')
    await expect(linhas).toHaveCount(5)
    await expect(cupom(page)).toContainText('006264')
    await expect(cupom(page)).not.toContainText('7898950236264')
    await expect(linhas.nth(4)).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('region', { name: 'Último item' })).toContainText('Piteira de vidro Squadafum 6 mm')
    await expect(page.getByText('R$ 100,00').filter({ visible: true }).first()).toBeVisible()
    if (testInfo.project.name === 'celular') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await expect(page.getByRole('button', { name: /Pagamento/ }).filter({ visible: true })).toBeVisible()
    } else {
      await expect(page.getByText('Qtde itens')).toBeVisible()
      await expect(page.getByRole('button', { name: /Formas de pagamento/ })).toContainText('Finalizar a venda')
    }
  })

  test('VE-03 · só teclado: "2*" + código lança 2, "0*" recusa, "-1" cancela e renumera', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [
      ['p-4120', 1],
      ['p-2210', 1],
    ])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await expect(page.getByRole('textbox', { name: 'Buscar produto' }).first()).toBeFocused()

    await lancarPelaBusca(page, '2*6264')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(3)
    await expect(cupom(page).getByRole('listitem').nth(2)).toContainText('2 × 5,00')

    await page.keyboard.type('0*6264')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Só quantidade inteira maior que zero').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cupom(page).getByRole('listitem')).toHaveCount(3)

    await page.keyboard.type('-1')
    await page.keyboard.press('Enter')
    const janela = page.getByRole('dialog', { name: 'Cancelar o item' })
    await expect(janela).toContainText('Item 001')
    await expect(janela).toContainText('Papelito Marrom c/ Piteira + Bandeja')
    await expect(janela).not.toContainText('Isqueiro')
    await page.keyboard.press('s')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(2)
    await expect(cupom(page).getByRole('listitem').first()).toContainText(/^001/)
    await expect(cupom(page).getByRole('listitem').first()).toContainText('Isqueiro')
  })

  test('VE-04 · F7 nova venda (não com a atual vazia), F8 troca; F2, F4, F5 não fazem nada', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(barra(page).getByRole('tab')).toHaveCount(1)
    await page.evaluate(() => ((window as unknown as { marca: number }).marca = 1))
    for (const k of ['F2', 'F4', 'F5']) await page.keyboard.press(k)
    expect(await page.evaluate(() => (window as unknown as { marca?: number }).marca)).toBe(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.keyboard.press('F7')
    await expect(barra(page).getByRole('tab')).toHaveCount(2)
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 2')
    await page.keyboard.press('F7')
    await expect(page.getByText('A venda atual ainda está vazia')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('F8')
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1')
    await expect(cupom(page)).toContainText('Seda Zomo King Size Brown')
  })

  test('VE-04 · toque na barra de vendas troca de venda', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const srv = criarServidorFalso()
    vendasDaPrevia(srv)
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 2')
    await barra(page).getByRole('tab', { name: /Venda 1/ }).tap()
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(5)
  })

  test('VE-04 · dois terminais: item lançado numa janela do Terminal 01 aparece na outra; o 02 não vê a venda do 01 e não vende a unidade reservada', async ({ doisTerminais }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]], 1)
    vendaCom(srv, [['p-2210', 1]], 2)
    const [a, b] = doisTerminais
    for (const t of [a, b]) {
      await ligarServidor(t.pagina, srv)
      await fixarHora(t.pagina, SERVIDOR)
    }
    // a e b no Terminal 01 (duas janelas do mesmo caixa)
    await a.pagina.goto(vitrine('/caixa/venda', 1))
    await b.pagina.goto(vitrine('/caixa/venda', 1))
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(1)

    await lancarPelaBusca(a.pagina, '9001')
    await expect(cupom(a.pagina).getByRole('listitem')).toHaveCount(2)
    // tempo real: a outra janela relê sozinha
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(2)
    await expect(b.pagina.getByRole('region', { name: 'Último item' })).toContainText('Narguilé Triton Mini')

    // b vira o Terminal 02: não vê a venda do 01 e a última unidade (reservada no 01) não entra
    await b.pagina.goto(vitrine('/caixa/venda', 2))
    await expect(barra(b.pagina).getByRole('tab')).toHaveCount(1)
    await expect(cupom(b.pagina)).toContainText('Isqueiro')
    await expect(cupom(b.pagina)).not.toContainText('Narguilé')
    await lancarPelaBusca(b.pagina, '9001')
    await expect(b.pagina.getByText('Sem estoque na frente de loja. Há 3 no fundo de loja: peça a reposição')).toBeVisible()
    await expect(cupom(b.pagina).getByRole('listitem')).toHaveCount(1)
  })

  test('VE-03 · Caixa livre: o código + Enter abre a venda com o item lançado', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa'))
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
    await page.keyboard.type('7702')
    await page.keyboard.press('Enter')
    await expect(cupom(page).getByRole('listitem')).toHaveCount(1)
    await expect(cupom(page)).toContainText('Piteira de vidro Squadafum 6 mm')
    // F6 cancela o cupom e volta ao Caixa livre
    await page.keyboard.press('F6')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeVisible()
  })

  test('VE-07 · F1 identifica o cliente (D13) só pelo teclado; F11 abre o menu: Sangria abre o D20, Troca sem tela avisa', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'computador', 'roteiro de teclado')
    const srv = criarServidorFalso()
    vendaCom(srv, [['p-6264', 1]])
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa/venda'))
    await expect(cupom(page).getByRole('listitem')).toHaveCount(1)

    await page.keyboard.press('F1')
    const janela = page.getByRole('dialog', { name: 'Identificar cliente' })
    await expect(janela).toBeVisible()
    await page.keyboard.type('mariana')
    await expect(janela.getByRole('option', { name: /Mariana Albuquerque/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(janela).toHaveCount(0)
    await expect(cupom(page)).toContainText('Mariana Albuquerque')
    await expect(barra(page).getByRole('tab', { selected: true })).toContainText('Venda 1 · Mariana')

    await page.keyboard.press('F11')
    const menu = page.getByRole('menu', { name: 'Menu principal' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /Trocar de venda/ })).toHaveAttribute('aria-disabled', 'true')
    await menu.getByRole('menuitem', { name: /Sangria/ }).focus()
    await page.keyboard.press('Enter')
    const sangria = page.getByRole('dialog', { name: 'Sangria' })
    await expect(sangria).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sangria).toHaveCount(0)

    await page.keyboard.press('F11')
    await page.getByRole('menu', { name: 'Menu principal' }).getByRole('menuitem', { name: 'Troca', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Troca ainda não disponível neste caixa')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByText('Troca ainda não disponível neste caixa')).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'Buscar produto' }).first()).toBeFocused()
  })

  test('VE-07 · toque: ☰ abre o menu no Caixa livre e na venda', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.use.hasTouch, 'só tablet e celular')
    const srv = criarServidorFalso()
    await ligarServidor(page, srv)
    await fixarHora(page, SERVIDOR)
    await page.goto(vitrine('/caixa'))
    await page.getByRole('button', { name: 'Menu principal' }).tap()
    await expect(page.getByRole('menu', { name: 'Menu principal' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /Cancelar cupom/ })).toHaveAttribute('aria-disabled', 'true')
  })
})
