// Ligação das telas de venda (D04, D07…) ao servidor em memória no Playwright: RPCs de venda e pagamento (recusa de regra =
// 400 do PostgREST) e o Realtime falso no WebSocket do Supabase. Nada vai ao Supabase da VPS. Usado por D04.e2e.ts e D07.e2e.ts.
import type { Page, WebSocketRoute } from '@playwright/test'
import { ErroFalso, type ServidorFalso } from './servidor-falso'
import { buscaFalsa, fichaDe } from '@/apps/caixa/clientes/D13/dados-teste'
import { historicoDe } from '@/apps/caixa/clientes/D15/dados-teste'

export const SERVIDOR = '2026-12-01T10:12:00-03:00'
export const vitrine = (url: string, terminal = 1) =>
  `/src/apps/caixa/_moldura/vitrine/index.html?caixa=aberto&terminal=${terminal}&url=${encodeURIComponent(url)}`
export const termId = (n: number) => `term-pnz-${String(n).padStart(2, '0')}`

type Corpo = Record<string, unknown>

/** Liga a página ao servidor em memória: RPCs de venda (recusa de regra = 400 do PostgREST) e o Realtime. */
export async function ligarServidor(page: Page, srv: ServidorFalso) {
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
  await rpc('pre_visualizar_cupom', (c) => srv.detalhe(String(c.p_venda_id))) // D10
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
  await rpc('ficha_cliente', (c) => srv.comPrazo(fichaDe(String(c.p_cliente_id)), String(c.p_cliente_id)))
  await rpc('hoje', () => srv.hoje())
  await rpc('historico_cliente', (c) => historicoDe(c)) // D15, pelo F4 dentro do F1
  await rpc('definir_cliente_venda', (c) => {
    const ficha = c.p_cliente_id ? fichaDe(String(c.p_cliente_id)) : null
    srv.definirCliente(String(c.p_venda_id), ficha ? { id: ficha.id, nome: ficha.nome, documento: ficha.documento } : null)
  })
  // D07: formas, finalizar_venda (devolve a linha como a RPC) e a senha do supervisor (D09)
  await rpc('formas_pagamento_caixa', (c) => srv.formas((c.p_cliente_id as string) ?? null))
  await rpc('finalizar_venda', (c) => [
    srv.finalizar(
      String(c.p_venda_id),
      c.p_pagamentos as { forma_id: string; valor: number }[],
      Number(c.p_desconto ?? 0),
      Number(c.p_acrescimo ?? 0),
      (c.p_token_desconto as string) ?? null,
      (c.p_token_prazo as string) ?? null,
      (c.p_prazo as { parcelas?: number; primeiro_vencimento?: string } | null) ?? null,
    ),
  ])
  await rpc('alterar_preco_item', (c) => [srv.alterarPreco(String(c.p_item_id), Number(c.p_preco_unitario), (c.p_token as string) ?? null)])
  await rpc('definir_observacao_venda', (c) => srv.definirObservacao(String(c.p_venda_id), String(c.p_observacao ?? '')))
  // D12 lê o "Desconto máximo sem senha" da loja direto da tabela (RLS libera a leitura)
  await page.route('**/rest/v1/configuracoes?**', (route) => {
    const h = route.request().headers()
    const cors = {
      'access-control-allow-origin': h['origin'] ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,OPTIONS',
      'access-control-allow-headers': h['access-control-request-headers'] ?? '*',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({ status: 200, headers: cors, json: { desconto_max_sem_senha: 5, prazo_vencimento_dias: 30, prazo_max_parcelas: 3 } })
  })
  await rpc('autorizadores', () => srv.autorizadores())
  await rpc('autorizar', (c) => srv.autorizar(String(c.p_acao), String(c.p_autorizador_id), String(c.p_senha)))
  await silenciarImpressao(page)
  await realtimeFalso(page, srv)
}

/** O cupom sai por window.print() num iframe (navegador): no teste, o diálogo "fecha" na hora. */
async function silenciarImpressao(page: Page) {
  await page.addInitScript(() => {
    Window.prototype.print = function (this: Window) {
      setTimeout(() => this.dispatchEvent(new Event('afterprint')), 0)
    }
  })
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
export function vendaCom(srv: ServidorFalso, itens: [string, number][], terminal = 1) {
  const id = srv.abrirVenda(termId(terminal))
  for (const [p, q] of itens) srv.lancar(id, p, q)
  return id
}

/** As duas vendas das prévias do FigCraft: Venda 1 · Mariana (7 itens, R$ 100,00) e Venda 2 (2 itens, R$ 23,00). */
export function vendasDaPrevia(srv: ServidorFalso) {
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

