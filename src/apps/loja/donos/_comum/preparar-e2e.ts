/*
  Para os testes de ponta a ponta do painel dos donos (O01 a O08). O banco da VPS não recebe escrita: o Auth e as RPCs
  são simulados aqui. Chame antes do page.goto:

    import { prepararDonos } from '@/apps/loja/donos/_comum/preparar-e2e'
    test.beforeEach(async ({ page }) => {
      await fixarHora(page, '2026-11-30T10:00:00-03:00', { parado: true })
      await prepararDonos(page)                         // já logado como administrador (sessão no aparelho)
      // await prepararDonos(page, { logado: false })   // anônimo: o login (senha 123456) também é simulado
      // await prepararDonos(page, { permissoes: ['loja.pedidos'] })
    })

  A sessão pronta vem do localStorage do supabase-js (chave sb-*-auth-token), sem passar pelo Auth. O token é só no
  formato: o navegador não confere assinatura e as rotas simuladas respondem por ele.
*/
import type { Page } from '@playwright/test'
import { simularRpc } from '@testes/e2e/utilitarios/teste'
import type { CompromissoAgenda } from './dados'
import { agendaExemplo, bairrosExemplo, configLojaExemplo, CONTAS_EXEMPLO, equipeExemplo, filtrarAgenda, filtrarPedidos, financeiroExemplo, pedidoAbertoExemplo, PEDIDOS_EXEMPLO, visaoGeralExemplo } from './exemplos-rpc'

export const AGORA_E2E = '2026-11-30T10:00:00-03:00'

export const LOJAS_E2E = [
  { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', cidade: 'Petrolina', uf: 'PE' },
  { id: 'loja-lem', codigo: 'LEM', nome: 'Smoke House LEM', cidade: 'Luís Eduardo Magalhães', uf: 'BA' },
]

export const PERMISSOES_DONOS = ['loja.painel', 'loja.pedidos', 'loja.equipe', 'lojas.todas']

export interface OpcoesDonosE2E {
  /** Já com a sessão pronta (padrão) ou anônimo, para testar o login. */
  logado?: boolean
  permissoes?: string[]
  nome?: string
  /** Simula as leituras do painel com as respostas de exemplo (padrão). Com false, o teste simula o que precisar. */
  leituras?: boolean
}

function jwtFalso(sub: string) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: 4102444800 })}.assinatura`
}

export function minhaSessaoE2E(permissoes: string[], nome = 'Donos') {
  return {
    usuario: { id: 'u-1', nome, login: 'donos', email: 'donos@exemplo.test', principal: false },
    perfil: { id: 'p-1', codigo: 'administrador', nome: 'Administrador', eh_administrador: true, autoriza_caixa: true, limite_desconto: 100 },
    loja_id: 'loja-pnz',
    lojas: LOJAS_E2E.map(({ id, codigo, nome: n, uf }) => ({ id, codigo, nome: n, uf })),
    terminal_fixo: null,
    permissoes,
    agora: AGORA_E2E,
  }
}

export async function prepararDonos(page: Page, opcoes: OpcoesDonosE2E = {}) {
  const { logado = true, permissoes = PERMISSOES_DONOS, nome = 'Donos', leituras = true } = opcoes
  const acesso = jwtFalso('auth-1')
  const usuario = { id: 'auth-1', aud: 'authenticated', role: 'authenticated', email: 'donos@exemplo.test', app_metadata: {}, user_metadata: {}, created_at: AGORA_E2E }

  if (logado) {
    const sessaoAuth = { access_token: acesso, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r-1', user: usuario }
    await page.addInitScript((sessao) => {
      const original = Storage.prototype.getItem
      const remover = Storage.prototype.removeItem
      let saiu = false
      Storage.prototype.getItem = function (chave: string) {
        if (!saiu && /^sb-.+-auth-token$/.test(chave)) return original.call(this, chave) ?? JSON.stringify(sessao)
        return original.call(this, chave)
      }
      Storage.prototype.removeItem = function (chave: string) {
        if (/^sb-.+-auth-token$/.test(chave)) saiu = true
        return remover.call(this, chave)
      }
    }, sessaoAuth)
  }

  await simularRpc(page, 'email_do_login', (corpo) => ((corpo as { p_login?: string })?.p_login?.toLowerCase() === 'donos' ? 'donos@exemplo.test' : null))
  await page.route(/\/auth\/v1\/token/, async (route) => {
    const req = route.request()
    const headers = { 'access-control-allow-origin': req.headers()['origin'] ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const corpo = req.postDataJSON() as { password?: string }
    if (corpo.password !== '123456') {
      return route.fulfill({ status: 400, headers, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } })
    }
    return route.fulfill({
      status: 200,
      headers,
      json: { access_token: acesso, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r-1', user: usuario },
    })
  })
  await page.route(/\/auth\/v1\/logout/, (route) =>
    route.fulfill({ status: 204, headers: { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*', 'access-control-allow-headers': '*' } }),
  )
  // leituras diretas de tabela (lojas, terminais, contas): com a resposta de preflight do CORS
  const lerTabela = (rota: RegExp, resposta: (url: URL) => unknown) =>
    page.route(rota, (route) => {
      const req = route.request()
      const h = req.headers()
      const cors = {
        'access-control-allow-origin': h['origin'] ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET,OPTIONS',
        'access-control-allow-headers': h['access-control-request-headers'] ?? '*',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      return route.fulfill({ status: 200, headers: cors, json: resposta(new URL(req.url())) })
    })
  await lerTabela(/\/rest\/v1\/lojas(\?|$)/, () => LOJAS_E2E)
  await lerTabela(/\/rest\/v1\/terminais(\?|$)/, () => [])
  await lerTabela(/\/rest\/v1\/contas(\?|$)/, (url) => {
    const loja = url.searchParams.get('loja_id')?.replace('eq.', '')
    return CONTAS_EXEMPLO.filter((c) => !loja || c.loja_id === loja).sort((a, b) => a.nome.localeCompare(b.nome)) // order=nome, como o banco
  })
  const sessao = await simularRpc(page, 'minha_sessao', minhaSessaoE2E(permissoes, nome))
  // sem tempo real nos testes: o canal do Realtime nunca abre
  await page.routeWebSocket(/realtime/, (ws) => ws.close())
  if (!leituras) return { sessao }
  const pedidosTrocados = new Map<string, string>()
  const geral = await simularRpc(page, 'donos_visao_geral', (c) => visaoGeralExemplo((c as { p_loja?: string })?.p_loja ?? 'ALL'))
  const financeiro = await simularRpc(page, 'donos_financeiro', () => financeiroExemplo())
  const pedidos = await simularRpc(page, 'donos_pedidos', (c) => filtrarPedidos(PEDIDOS_EXEMPLO, c as { p_loja?: string }, pedidosTrocados))
  const pedido = await simularRpc(page, 'donos_pedido', (c) => pedidoAbertoExemplo((c as { p_pedido_id: string }).p_pedido_id, pedidosTrocados))
  const equipe = await simularRpc(page, 'donos_equipe', () => equipeExemplo())
  // gravação simulada: guarda a nova situação (o banco da VPS nunca recebe escrita nos testes)
  const atualizar = await simularRpc(page, 'atualizar_pedido', (c) => {
    const a = c as { p_pedido_id: string; p_situacao?: string }
    if (a.p_situacao) pedidosTrocados.set(a.p_pedido_id, a.p_situacao)
    return null
  })
  const pagarConta = await simularRpc(page, 'pagar_conta', null)
  const salvarConta = await simularRpc(page, 'salvar_conta_pagar', 'cp-novo')
  // Equipe (O06): gravações simuladas, só guardam o que a tela mandou
  const salvarColaborador = await simularRpc(page, 'salvar_colaborador', 'c-novo')
  const salvarTarefa = await simularRpc(page, 'salvar_tarefa', 't-novo')
  const pagarComissoes = await simularRpc(page, 'pagar_comissoes', 29.57)
  // Agenda (O07): a lista acompanha o que o teste agenda e exclui (o banco da VPS nunca recebe escrita)
  const eventosNovos: CompromissoAgenda[] = []
  const eventosExcluidos = new Set<string>()
  const agenda = await simularRpc(page, 'donos_agenda', (c) =>
    filtrarAgenda([...agendaExemplo(), ...eventosNovos].filter((e) => !eventosExcluidos.has(e.id)), c as { p_de: string; p_ate: string; p_loja?: string }),
  )
  const salvarEvento = await simularRpc(page, 'salvar_evento_agenda', (c) => {
    const d = (c as { p_dados: { titulo: string; tipo: string; data: string; hora: string | null; loja: string; responsavel: string | null } }).p_dados
    const id = `ag-novo-${eventosNovos.length + 1}`
    eventosNovos.push({ id, titulo: d.titulo, tipo: d.tipo, data: d.data, hora: d.hora ? `${d.hora}:00` : null, loja: d.loja, responsavel: d.responsavel })
    return id
  })
  const excluirEvento = await simularRpc(page, 'excluir_evento_agenda', (c) => {
    eventosExcluidos.add((c as { p_id: string }).p_id)
    return null
  })
  // Ajustes (O08): loja_config e bairros_entrega são lidos das tabelas; a leitura acompanha o que o teste grava
  const siglaDaLoja = (url: URL) => LOJAS_E2E.find((l) => l.id === url.searchParams.get('loja_id')?.replace('eq.', ''))?.codigo ?? ''
  const configMudada = new Map<string, Record<string, unknown>>()
  const bairrosMudados = new Map<string, { id: string; nome: string; taxa: number; ativo: boolean; provisorio: boolean }[]>()
  const bairrosDa = (sigla: string) => bairrosMudados.get(sigla) ?? bairrosExemplo(sigla)
  await lerTabela(/\/rest\/v1\/loja_config(\?|$)/, (url) => {
    const sigla = siglaDaLoja(url)
    return [{ ...configLojaExemplo(sigla), ...configMudada.get(sigla) }]
  })
  await lerTabela(/\/rest\/v1\/bairros_entrega(\?|$)/, (url) => [...bairrosDa(siglaDaLoja(url))].sort((a, b) => a.nome.localeCompare(b.nome))) // order=nome, como o banco
  const salvarAjustes = await simularRpc(page, 'salvar_ajustes_loja', (c) => {
    const a = c as { p_loja: string; p_dados: Record<string, unknown> }
    configMudada.set(a.p_loja, { ...configMudada.get(a.p_loja), ...a.p_dados })
    return null
  })
  const salvarBairro = await simularRpc(page, 'salvar_bairro_entrega', (c) => {
    const a = c as { p_id: string | null; p_loja: string; p_nome: string; p_taxa: number; p_ativo: boolean }
    const lista = bairrosDa(a.p_loja)
    const id = a.p_id ?? `b-novo-${lista.length + 1}`
    const linha = { id, nome: a.p_nome, taxa: a.p_taxa, ativo: a.p_ativo, provisorio: false }
    bairrosMudados.set(a.p_loja, a.p_id ? lista.map((b) => (b.id === id ? { ...b, ...linha, provisorio: b.provisorio } : b)) : [...lista, linha])
    return id
  })
  return {
    sessao,
    geral,
    financeiro,
    pedidos,
    pedido,
    equipe,
    atualizar,
    pedidosTrocados,
    pagarConta,
    salvarConta,
    salvarColaborador,
    salvarTarefa,
    pagarComissoes,
    agenda,
    salvarEvento,
    excluirEvento,
    salvarAjustes,
    salvarBairro,
  }
}
