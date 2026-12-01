// Fechamento (caixas_do_dia + resumo_caixa), contas a pagar (contas_pagar_lista), caixa geral e fluxo de
// caixa (caixa_geral). Só leitura. As somas são em centavos para bater com o caixa e o financeiro.

import type { ResumoCaixa } from '@/lib/rpc/tipos-retorno'
import { centavos } from '../formatos'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio, Linha } from '../tipos'
import { diasDoPeriodo, reaisDe, rotulo, texto, valor } from './_comum'

type Carregar = (f: FiltrosRelatorio, a: { lojaId: string }) => Promise<DadosRelatorio>

// ── Fechamento ─────────────────────────────────────────────────────────────────
export const fechamento: DefinicaoRelatorio = {
  id: 'fechamento',
  titulo: 'Fechamento',
  categoria: 'Caixa',
  filtros: { periodo: true, operador: true },
  permissao: 'host.caixas',
  secoes: [
    {
      id: 'caixas',
      titulo: 'Caixas',
      colunas: [
        { chave: 'aberto', rotulo: 'Abertura', tipo: 'dataHora' },
        { chave: 'terminal', rotulo: 'Terminal', tipo: 'texto' },
        { chave: 'operador', rotulo: 'Operador', tipo: 'texto', peso: 2 },
        { chave: 'fechado', rotulo: 'Fechamento', tipo: 'dataHora' },
        { chave: 'situacao', rotulo: 'Situação', tipo: 'texto', peso: 2 },
        { chave: 'vendido', rotulo: 'Vendido', tipo: 'dinheiro' },
      ],
      resumo: [
        { rotulo: 'Vendas abertas / DAVs sem nota', valores: [
          { calculo: { tipo: 'soma', chave: 'vendasAbertas' }, tipo: 'inteiro' },
          { calculo: { tipo: 'soma', chave: 'davsSemNota' }, tipo: 'inteiro' },
        ] },
      ],
      celular: { esquerda: ['aberto', 'operador'], direita: 'vendido' },
      vazio: 'Nenhum caixa no período',
    },
    {
      id: 'formas',
      titulo: 'Recebido por forma',
      colunas: [
        { chave: 'forma', rotulo: 'Forma', tipo: 'texto', peso: 3 },
        { chave: 'vendas', rotulo: 'Vendas', tipo: 'dinheiro' },
        { chave: 'clientes', rotulo: 'Recebido de clientes', tipo: 'dinheiro' },
        { chave: 'total', rotulo: 'Total', tipo: 'dinheiro' },
      ],
      celular: { esquerda: ['forma'], direita: 'total' },
      ocultarSeVazia: true,
    },
    {
      id: 'totalizadores',
      titulo: 'Totalizadores',
      total: false,
      colunas: [
        { chave: 'item', rotulo: 'Item', tipo: 'texto', peso: 3 },
        { chave: 'valor', rotulo: 'Valor', tipo: 'dinheiro' },
      ],
      ocultarSeVazia: true,
    },
    {
      id: 'divergencias',
      titulo: 'Divergências',
      // a seção só aparece quando houver divergência (especificação)
      ocultarSeVazia: true,
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'dataHora' },
        { chave: 'forma', rotulo: 'Forma', tipo: 'texto' },
        { chave: 'sistema', rotulo: 'Sistema', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'contado', rotulo: 'Contado', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'diferenca', rotulo: 'Diferença', tipo: 'dinheiro' },
        { chave: 'motivo', rotulo: 'Motivo', tipo: 'texto', peso: 3 },
        { chave: 'usuario', rotulo: 'Lançou', tipo: 'texto' },
      ],
      celular: { esquerda: ['forma', 'motivo'], direita: 'diferenca' },
    },
  ],
}

/** Junta os resumos dos caixas do período nas seções do fechamento. Exportada para o teste. */
export function fechamentoDosResumos(
  caixas: Array<{ id: string; terminal: number; operador: string; operador_id?: string; aberto_em: string; fechado_em: string | null; vendido: number; situacao: string }>,
  resumos: ResumoCaixa[],
): DadosRelatorio {
  const porId = new Map(resumos.map((r) => [r.caixa_id, r]))
  const formas = new Map<string, { vendas: number; clientes: number; total: number }>()
  const soma = { dav: 0, nfce: 0, prazo: 0, clientes: 0, devolucoes: 0, sangrias: 0, suprimentos: 0, gaveta: 0 }
  const c = (v: unknown) => centavos(valor(v)) ?? 0
  for (const r of resumos) {
    for (const f of r.por_forma ?? []) {
      const s = formas.get(f.forma) ?? { vendas: 0, clientes: 0, total: 0 }
      s.vendas += c(f.vendas)
      s.clientes += c(f.recebido_clientes)
      s.total += c(f.total)
      formas.set(f.forma, s)
    }
    soma.dav += c(r.vendido_dav)
    soma.nfce += c(r.vendido_nfce)
    soma.prazo += c(r.prazo_liquido)
    soma.clientes += c(r.recebido_clientes)
    soma.devolucoes += c(r.devolucoes)
    soma.sangrias += c(r.sangrias)
    soma.suprimentos += c(r.suprimentos)
    soma.gaveta += c(r.dinheiro_gaveta)
  }
  return {
    caixas: caixas.map(
      (cx): Linha => ({
        aberto: cx.aberto_em,
        terminal: `Terminal ${String(cx.terminal).padStart(2, '0')}`,
        operador: cx.operador,
        fechado: cx.fechado_em,
        situacao: rotulo(cx.situacao),
        vendido: valor(cx.vendido),
        vendasAbertas: porId.get(cx.id)?.vendas_abertas ?? null,
        davsSemNota: porId.get(cx.id)?.davs_sem_nota ?? null,
      }),
    ),
    formas: [...formas].map(([forma, s]) => ({ forma, vendas: reaisDe(s.vendas), clientes: reaisDe(s.clientes), total: reaisDe(s.total) })),
    totalizadores: resumos.length
      ? [
          { item: 'Vendido no DAV', valor: reaisDe(soma.dav) },
          { item: 'Vendido no NFC-e', valor: reaisDe(soma.nfce) },
          { item: 'PRAZO líquido', valor: reaisDe(soma.prazo) },
          { item: 'Recebido de clientes', valor: reaisDe(soma.clientes) },
          { item: 'Devoluções', valor: reaisDe(soma.devolucoes) },
          { item: 'Sangrias', valor: reaisDe(soma.sangrias) },
          { item: 'Suprimentos', valor: reaisDe(soma.suprimentos) },
          { item: 'Dinheiro na gaveta', valor: reaisDe(soma.gaveta) },
        ]
      : [],
    divergencias: resumos.flatMap((r) =>
      (r.divergencias ?? []).map(
        (d): Linha => ({
          data: d.criado_em,
          forma: d.forma,
          sistema: valor(d.valor_sistema),
          contado: valor(d.valor_contado),
          diferenca: valor(d.diferenca),
          motivo: [texto(d.motivo), texto(d.observacao)].filter(Boolean).join(' · '),
          usuario: d.usuario,
        }),
      ),
    ),
  }
}

export const carregarFechamento: Carregar = async (f, a) => {
  const { caixasDoDia, resumoCaixa } = await import('@/lib/rpc')
  // o fechamento usa o período filtrado: os caixas abertos em cada dia do período
  const vistos = new Map<string, Awaited<ReturnType<typeof caixasDoDia>>[number]>()
  const dias = diasDoPeriodo(f.inicio, f.fim)
  for (let i = 0; i < dias.length; i += 7) {
    const lotes = await Promise.all(dias.slice(i, i + 7).map((d) => caixasDoDia({ p_loja_id: a.lojaId, p_data: d })))
    for (const cx of lotes.flat()) vistos.set(cx.id, cx)
  }
  // filtro Operador pelo id de quem abriu o caixa (operador_id, migração 0960)
  const caixas = [...vistos.values()]
    .filter((cx) => !f.operadorId || cx.operador_id === f.operadorId)
    .sort((x, y) => x.aberto_em.localeCompare(y.aberto_em))
  const resumos: ResumoCaixa[] = []
  for (let i = 0; i < caixas.length; i += 6) {
    resumos.push(...(await Promise.all(caixas.slice(i, i + 6).map((cx) => resumoCaixa({ p_caixa_id: cx.id })))))
  }
  return fechamentoDosResumos(caixas, resumos)
}

// ── Contas a pagar ─────────────────────────────────────────────────────────────
export const contasPagar: DefinicaoRelatorio = {
  id: 'contas-pagar',
  titulo: 'Contas a pagar',
  categoria: 'Financeiro',
  // período pelo vencimento; conta a pagar não tem operador
  filtros: { periodo: true, operador: false },
  permissao: 'financeiro.pagar',
  secoes: [
    {
      id: 'contas',
      titulo: 'Pelo vencimento',
      agrupar: { chave: 'situacao' },
      total: false,
      colunas: [
        { chave: 'vencimento', rotulo: 'Vencimento', tipo: 'data' },
        { chave: 'fornecedor', rotulo: 'Fornecedor', tipo: 'texto', peso: 2 },
        { chave: 'descricao', rotulo: 'Descrição', tipo: 'texto', peso: 2 },
        { chave: 'documento', rotulo: 'Documento', tipo: 'codigo' },
        { chave: 'valor', rotulo: 'Valor', tipo: 'dinheiro' },
        { chave: 'pago', rotulo: 'Pago', tipo: 'dinheiro' },
        { chave: 'falta', rotulo: 'Falta', tipo: 'dinheiro' },
      ],
      celular: { esquerda: ['vencimento', 'fornecedor'], direita: 'falta' },
      vazio: 'Nenhuma conta com vencimento no período',
    },
  ],
}
export const carregarContasPagar: Carregar = async (f, a) => {
  const { contasPagarLista } = await import('@/lib/rpc')
  const linhas = await contasPagarLista({ p_loja_id: a.lojaId, p_situacao: 'todas', p_de: f.inicio, p_ate: f.fim })
  return {
    contas: linhas.map(
      (l): Linha => ({
        vencimento: l.vencimento,
        fornecedor: texto(l.fornecedor) ?? 'Sem fornecedor',
        descricao: texto(l.descricao),
        documento: texto(l.documento),
        valor: valor(l.valor),
        pago: valor(l.pago_valor),
        falta: valor(l.falta),
        situacao: l.situacao === 'aberta' && l.vencida ? 'Vencida' : rotulo(l.situacao),
      }),
    ),
  }
}

// ── Caixa geral e fluxo de caixa ───────────────────────────────────────────────
export const caixaGeral: DefinicaoRelatorio = {
  id: 'caixa-geral',
  titulo: 'Caixa geral',
  categoria: 'Financeiro',
  filtros: { periodo: true, operador: true },
  permissao: 'financeiro.caixa_geral',
  orientacao: 'paisagem',
  secoes: [
    {
      id: 'lancamentos',
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'data' },
        { chave: 'conta', rotulo: 'Conta', tipo: 'texto', peso: 1.5 },
        { chave: 'categoria', rotulo: 'Categoria', tipo: 'texto', peso: 1.5 },
        { chave: 'descricao', rotulo: 'Descrição', tipo: 'texto', peso: 3 },
        { chave: 'entrada', rotulo: 'Entrada', tipo: 'dinheiro' },
        { chave: 'saida', rotulo: 'Saída', tipo: 'dinheiro' },
        { chave: 'usuario', rotulo: 'Usuário', tipo: 'texto' },
      ],
      resumo: [{ rotulo: 'Saldo do período (entradas − saídas)', valores: [{ calculo: (ls) => saldoCentavos(ls) / 100, tipo: 'dinheiro' }] }],
      celular: { esquerda: ['data', 'descricao'], direita: 'entrada' },
      vazio: 'Nenhum lançamento no período',
    },
  ],
}

export const fluxoCaixa: DefinicaoRelatorio = {
  id: 'fluxo-caixa',
  titulo: 'Fluxo de caixa',
  categoria: 'Financeiro',
  filtros: { periodo: true, operador: true },
  permissao: 'financeiro.caixa_geral',
  secoes: [
    {
      id: 'dias',
      colunas: [
        { chave: 'data', rotulo: 'Data', tipo: 'data' },
        { chave: 'entradas', rotulo: 'Entradas', tipo: 'dinheiro' },
        { chave: 'saidas', rotulo: 'Saídas', tipo: 'dinheiro' },
        { chave: 'saldo', rotulo: 'Saldo do dia', tipo: 'dinheiro' },
        { chave: 'acumulado', rotulo: 'Acumulado', tipo: 'dinheiro', total: 'nenhum' },
      ],
      celular: { esquerda: ['data'], direita: 'saldo' },
      vazio: 'Nenhum lançamento no período',
    },
  ],
}

function saldoCentavos(ls: readonly Linha[]): number {
  return ls.reduce((s, l) => s + (centavos(l.entrada) ?? 0) - (centavos(l.saida) ?? 0), 0)
}

async function lancamentos(f: FiltrosRelatorio, lojaId: string): Promise<Linha[]> {
  const { caixaGeral: lerCaixaGeral } = await import('@/lib/rpc')
  // o operador é filtrado no banco (p_operador_id, migração 0960)
  const linhas = await lerCaixaGeral({ p_loja_id: lojaId, p_de: f.inicio, p_ate: f.fim, ...(f.operadorId ? { p_operador_id: f.operadorId } : {}) })
  return lancamentosDasLinhas(linhas)
}

/** Lançamento (valor sempre positivo + tipo) em colunas Entrada e Saída. Exportada para o teste. */
export function lancamentosDasLinhas(linhas: Array<{ data: string; conta: string; tipo: string; categoria: string; descricao: string; valor: number; usuario: string }>): Linha[] {
  return linhas.map((l) => ({
    data: l.data,
    conta: texto(l.conta),
    categoria: rotulo(l.categoria),
    descricao: texto(l.descricao),
    entrada: l.tipo === 'entrada' ? valor(l.valor) : null,
    saida: l.tipo === 'saida' ? valor(l.valor) : null,
    usuario: texto(l.usuario),
  }))
}

/** Lançamentos somados por dia, com o saldo acumulado (centavos). Exportada para o teste. */
export function fluxoDosLancamentos(ls: Linha[]): Linha[] {
  const dias = new Map<string, { e: number; s: number }>()
  for (const l of ls) {
    const d = String(l.data)
    const t = dias.get(d) ?? { e: 0, s: 0 }
    t.e += centavos(l.entrada) ?? 0
    t.s += centavos(l.saida) ?? 0
    dias.set(d, t)
  }
  let acumulado = 0
  return [...dias]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([data, t]) => {
      acumulado += t.e - t.s
      return { data, entradas: reaisDe(t.e), saidas: reaisDe(t.s), saldo: reaisDe(t.e - t.s), acumulado: reaisDe(acumulado) }
    })
}

export const carregarCaixaGeral: Carregar = async (f, a) => ({ lancamentos: await lancamentos(f, a.lojaId) })
export const carregarFluxoCaixa: Carregar = async (f, a) => ({ dias: fluxoDosLancamentos(await lancamentos(f, a.lojaId)) })
