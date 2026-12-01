// H11 · Rastrear produto: contas e textos puros (sem banco), testados à parte.
// Cada movimento do banco é de um local. A transferência (e a desfeita) gera dois movimentos, um em cada local,
// com a mesma origem; na linha do tempo viram um evento só (Fundo → Frente) e o saldo mostra os dois locais.
import { NOME_LOCAL, noLocal, type LocalEstoque } from '../_comum/locais'

export type TipoMovimento =
  | 'estoque_inicial'
  | 'entrada'
  | 'saida'
  | 'transferencia'
  | 'transferencia_desfeita'
  | 'venda'
  | 'venda_cancelada'
  | 'troca'
  | 'troca_desfeita'
  | 'devolucao'
  | 'nota_compra'

export interface Movimento {
  id: string
  criado_em: string
  tipo: TipoMovimento | string
  local: LocalEstoque
  /** Com sinal: + entra, − sai. */
  quantidade: number
  saldo_antes: number
  saldo_depois: number
  motivo: string | null
  observacao: string | null
  documento: string | null
  origem_tabela: string | null
  origem_id: string | null
  usuario: string | null
  /**
   * Ordem em que o banco gravou o movimento no local (coluna sequencial de `estoque_movimentos`, pedida ao
   * pdv-banco; nome provisório `seq`). `criado_em` é a hora do início da transação, e duas transações
   * simultâneas gravam a corrente fora de ordem. Com a sequência em todas as linhas, a conferência é exata.
   */
  seq?: number | null
}

export const ROTULO_TIPO: Record<string, string> = {
  estoque_inicial: 'Estoque inicial',
  entrada: 'Entrada manual',
  saida: 'Saída manual',
  transferencia: 'Transferência',
  transferencia_desfeita: 'Transferência desfeita',
  venda: 'Venda',
  venda_cancelada: 'Venda cancelada',
  troca: 'Troca',
  troca_desfeita: 'Troca desfeita',
  devolucao: 'Devolução',
  nota_compra: 'Entrada por nota (XML)',
}

const TRANSFERENCIAS = new Set(['transferencia', 'transferencia_desfeita'])

export interface Evento {
  chave: string
  criado_em: string
  tipo: string
  movs: Movimento[]
  locais: LocalEstoque[]
  /** Só transferência: de onde saiu e para onde foi. */
  de?: LocalEstoque
  para?: LocalEstoque
  usuario: string | null
  motivo: string | null
  observacao: string | null
  documento: string | null
}

const primeiro = (a: Movimento[]) => a[0]

/** Junta os dois movimentos de uma transferência (ou desfeita) num evento; os demais ficam um para um. */
export function agruparEventos(movs: Movimento[]): Evento[] {
  const eventos: Evento[] = []
  const porChave = new Map<string, Evento>()
  for (const m of movs) {
    const chave = TRANSFERENCIAS.has(m.tipo) && m.origem_id ? `${m.tipo}:${m.origem_id}` : `mov:${m.id}`
    const existente = porChave.get(chave)
    if (existente) {
      existente.movs.push(m)
      if (!existente.locais.includes(m.local)) existente.locais.push(m.local)
      continue
    }
    const e: Evento = {
      chave,
      criado_em: m.criado_em,
      tipo: m.tipo,
      movs: [m],
      locais: [m.local],
      usuario: m.usuario,
      motivo: m.motivo,
      observacao: m.observacao,
      documento: m.documento,
    }
    porChave.set(chave, e)
    eventos.push(e)
  }
  for (const e of eventos) {
    if (!TRANSFERENCIAS.has(e.tipo)) continue
    e.de = e.movs.find((m) => m.quantidade < 0)?.local
    e.para = e.movs.find((m) => m.quantidade > 0)?.local
  }
  return eventos
}

export type FiltroLocal = 'todos' | LocalEstoque

export const tocaLocal = (e: Evento, f: FiltroLocal) => f === 'todos' || e.locais.includes(f)

export function contarPorLocal(eventos: Evento[]): Record<FiltroLocal, number> {
  return {
    todos: eventos.length,
    frente: eventos.filter((e) => e.locais.includes('frente')).length,
    fundo: eventos.filter((e) => e.locais.includes('fundo')).length,
  }
}

// Motivos das entradas e saídas manuais como aparecem na linha do tempo (códigos do banco; texto curto).
const MOTIVO_CURTO: Record<string, string> = {
  compra_sem_nota: 'compra sem nota',
  devolucao_cliente: 'devolução de cliente',
  bonificacao: 'bonificação',
  ajuste_inventario: 'ajuste de inventário',
  transferencia_outra_loja: 'transferência de outra loja',
  perda_avaria: 'perda ou avaria',
  vencido: 'produto vencido',
  uso_interno: 'uso interno',
  brinde_amostra: 'brinde ou amostra',
  furto_extravio: 'furto ou extravio',
  outro: 'outro',
}

/** "Venda", "Entrada manual · bonificação", "Saída manual · perda ou avaria". */
export function rotuloDoTipo(e: Evento): string {
  const base = ROTULO_TIPO[e.tipo] ?? e.tipo
  if ((e.tipo === 'entrada' || e.tipo === 'saida') && e.motivo) return `${base} · ${MOTIVO_CURTO[e.motivo] ?? e.motivo}`
  return base
}

/** Texto miúdo embaixo do tipo: a observação do lançamento ou o motivo de ter desfeito a transferência. */
export function detalheDoEvento(e: Evento): string | null {
  return (e.tipo === 'transferencia_desfeita' ? e.motivo : e.observacao) || null
}

/** Local da linha: "Frente de loja" (um local) ou "Fundo → Frente" (transferência). */
export function textoLocal(e: Evento): string {
  if (e.de && e.para) return `${CURTO[e.de]} → ${CURTO[e.para]}`
  return NOME_LOCAL[e.locais[0]]
}
const CURTO: Record<LocalEstoque, string> = { frente: 'Frente', fundo: 'Fundo' }

/** Documento: a transferência aparece como TR-000181; os outros, como o banco guardou. */
export function documentoDoEvento(e: Evento): string {
  if (TRANSFERENCIAS.has(e.tipo)) {
    const n = /(\d+)/.exec(e.documento ?? '')?.[1]
    if (n) return `TR-${n.padStart(6, '0')}`
  }
  return e.documento ?? ''
}

/** Quantidade da linha. Transferência em "Frente e Fundo" é neutra (quantidade movida); com um local, é a do local. */
export function quantidadeDoEvento(e: Evento, f: FiltroLocal): { valor: number; neutra: boolean } {
  if (e.de && e.para) {
    const m = f === 'todos' ? undefined : e.movs.find((x) => x.local === f)
    return m ? { valor: m.quantidade, neutra: false } : { valor: Math.abs(primeiro(e.movs).quantidade), neutra: true }
  }
  return { valor: primeiro(e.movs).quantidade, neutra: false }
}

/** Saldo depois de cada local do evento (só o do local filtrado quando há filtro). */
export function saldosDoEvento(e: Evento, f: FiltroLocal): { local: LocalEstoque; saldo: number }[] {
  return (['frente', 'fundo'] as const)
    .filter((l) => (f === 'todos' || f === l) && e.movs.some((m) => m.local === l))
    .map((l) => ({ local: l, saldo: e.movs.find((m) => m.local === l)!.saldo_depois }))
}

export const comSinal = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

export interface ConferenciaLocal {
  local: LocalEstoque
  movimentos: number
  /** Soma das quantidades no período. */
  soma: number
  /** Saldo antes do primeiro movimento e depois do último (null sem movimento). */
  inicio: number | null
  fim: number | null
  /** Saldo atual do local, se o período vai até hoje. */
  atual: number | null
  ok: boolean
  erro?: string
}

export interface OpcoesConferencia {
  /** O período vai até hoje: o saldo final tem de ser o saldo atual. */
  ateHoje: boolean
  /** O período começa no cadastro do produto (ou antes): o primeiro saldo tem de ser zero. */
  desdeCadastro: boolean
}

/**
 * Confere os movimentos de cada local entre si e com o saldo atual:
 * - cada linha: saldo depois − saldo antes = quantidade;
 * - a corrente fecha, na ordem em que o banco gravou (`seq`, quando vem) ou na do horário: o saldo depois de um
 *   movimento é o saldo antes do seguinte, sem movimento faltando. Sem `seq`, só movimentos a até 5 segundos uns
 *   dos outros (grupo) podem trocar de lugar, e a ordem do grupo vem do encadeamento dos saldos;
 * - a soma das quantidades leva do saldo inicial ao final;
 * - período a partir do cadastro: o saldo inicial é zero (sem movimento, o saldo atual também);
 * - período até hoje: o saldo final é o saldo atual do local (sem movimento, vale o que o período antes deixou,
 *   que só se sabe quando o período começa no cadastro: saldo atual zero).
 */
export function conferirSaldos(movs: Movimento[], saldosAtuais: Record<LocalEstoque, number>, opcoes: OpcoesConferencia): ConferenciaLocal[] {
  return (['frente', 'fundo'] as const).map((local) => conferirLocal(local, movs.filter((m) => m.local === local), saldosAtuais[local], opcoes))
}

/** Instante em microssegundos (o banco guarda microssegundos; o Date só chega aos milissegundos). */
export function instanteEmMicros(iso: string): number {
  const fracao = /\.(\d+)/.exec(iso)?.[1] ?? ''
  const semFracao = iso.replace(/\.\d+/, '')
  return Date.parse(semFracao) * 1000 + Number(fracao.padEnd(6, '0').slice(0, 6))
}

/**
 * Inversão que a conferência aceita entre movimentos de horários próximos (sem a sequência do banco): `criado_em`
 * é a hora do início da transação, e quem espera a trava grava depois de quem começou mais tarde. 5 segundos
 * cobrem espera de trava e transação demorada; mais que isso é movimento faltando de verdade.
 */
export const JANELA_INVERSAO_MICROS = 5_000_000

/**
 * Ordem que encadeia os movimentos (arestas saldo antes → saldo depois) a partir do saldo corrente, ou null se não
 * há (corrente null = livre: o início é o único saldo com saída a mais que entrada). É o caminho euleriano do grafo
 * de saldos (Hierholzer, sem tentar ordens), então serve para qualquer quantidade de movimentos no mesmo instante.
 * `movs` vem do mais antigo ao mais novo: entre ordens possíveis, a do horário é a preferida.
 */
export function encadear(movs: Movimento[], corrente: number | null): Movimento[] | null {
  if (movs.length === 0) return []
  const saem = new Map<number, Movimento[]>()
  const saldo = new Map<number, number>() // saídas − entradas de cada saldo
  for (const m of [...movs].reverse()) {
    const lista = saem.get(m.saldo_antes) ?? []
    lista.push(m) // o mais antigo fica por último: sai primeiro
    saem.set(m.saldo_antes, lista)
    saldo.set(m.saldo_antes, (saldo.get(m.saldo_antes) ?? 0) + 1)
    saldo.set(m.saldo_depois, (saldo.get(m.saldo_depois) ?? 0) - 1)
  }
  let inicio = corrente
  if (inicio === null) {
    const cabecas = [...saldo].filter(([, n]) => n === 1)
    if (cabecas.length > 1) return null
    inicio = cabecas[0]?.[0] ?? movs[0].saldo_antes
  }
  const pilha: { no: number; via?: Movimento }[] = [{ no: inicio }]
  const feito: Movimento[] = []
  while (pilha.length > 0) {
    const topo = pilha[pilha.length - 1]
    const proximo = saem.get(topo.no)?.pop()
    if (proximo) pilha.push({ no: proximo.saldo_depois, via: proximo })
    else {
      pilha.pop()
      if (topo.via) feito.push(topo.via)
    }
  }
  const ordem = feito.reverse()
  if (ordem.length !== movs.length) return null
  let c = inicio
  for (const m of ordem) {
    if (m.saldo_antes !== c) return null
    c = m.saldo_depois
  }
  return ordem
}

const hora = (iso: string) => iso.slice(0, 16).replace('T', ' ')

function conferirLocal(local: LocalEstoque, linhas: Movimento[], saldoAtual: number, o: OpcoesConferencia): ConferenciaLocal {
  const atual = o.ateHoje ? saldoAtual : null
  const base = { local, movimentos: linhas.length, soma: linhas.reduce((s, m) => s + m.quantidade, 0), atual }
  const falha = (erro: string, inicio: number | null = null, fim: number | null = null): ConferenciaLocal => ({ ...base, inicio, fim, ok: false, erro })

  if (linhas.length === 0) {
    // Sem movimento desde o cadastro até hoje, o estoque só pode ser zero.
    if (o.ateHoje && o.desdeCadastro && saldoAtual !== 0) return falha(`Não há nenhum movimento ${noLocal(local)}, mas o saldo atual é ${saldoAtual}`)
    return { ...base, inicio: null, fim: null, ok: true }
  }

  const ruim = linhas.find((m) => m.saldo_depois - m.saldo_antes !== m.quantidade)
  if (ruim) return falha(`O movimento de ${ruim.criado_em.slice(0, 10)} não fecha: ${ruim.saldo_antes} ${ruim.quantidade > 0 ? '+' : '−'} ${Math.abs(ruim.quantidade)} não dá ${ruim.saldo_depois}`)

  // Do mais velho ao mais novo (a RPC devolve do mais novo ao mais velho).
  const ordenadas = linhas
    .map((m, i) => ({ m, i, t: instanteEmMicros(m.criado_em) }))
    .sort((a, b) => a.t - b.t || b.i - a.i)
  const comSeq = linhas.every((m) => m.seq != null)
  // Com a sequência do banco a ordem é exata (um movimento por vez); sem ela, movimentos a poucos segundos uns dos
  // outros formam um grupo e podem se reordenar para fechar a corrente.
  const grupos: Movimento[][] = []
  if (comSeq) for (const m of [...linhas].sort((a, b) => Number(a.seq) - Number(b.seq))) grupos.push([m])
  else {
    let ultimoT: number | null = null
    for (const { m, t } of ordenadas) {
      if (ultimoT !== null && t - ultimoT <= JANELA_INVERSAO_MICROS) grupos[grupos.length - 1].push(m)
      else grupos.push([m])
      ultimoT = t
    }
  }

  const cadeia: Movimento[] = []
  // Desde o cadastro a corrente parte de zero; senão, o primeiro grupo define de onde parte.
  let corrente: number | null = o.desdeCadastro ? 0 : null
  for (const g of grupos) {
    const ordem = encadear(g, corrente)
    if (!ordem) {
      const p = g.find((m) => m.saldo_antes !== corrente) ?? g[0]
      if (corrente === 0 && cadeia.length === 0 && o.desdeCadastro) {
        // o primeiro grupo não parte de zero: diz de onde ele parte
        const solto = encadear(g, null)
        if (solto) return falha(`O primeiro movimento parte de ${solto[0].saldo_antes}, não de zero: falta movimento antes dele`, solto[0].saldo_antes, null)
      }
      return falha(
        corrente === null
          ? `Os movimentos de ${hora(p.criado_em)} não se encadeiam`
          : `Falta movimento na linha do tempo: depois de ${corrente} vem um movimento que parte de ${p.saldo_antes} (${hora(p.criado_em)})`,
      )
    }
    cadeia.push(...ordem)
    corrente = ordem[ordem.length - 1].saldo_depois
  }
  const inicio = cadeia[0].saldo_antes
  const fim = cadeia[cadeia.length - 1].saldo_depois
  if (o.desdeCadastro && inicio !== 0) return falha(`O primeiro movimento parte de ${inicio}, não de zero: falta movimento antes dele`, inicio, fim)
  if (fim - inicio !== base.soma) return falha('A soma dos movimentos não leva do saldo inicial ao final', inicio, fim)
  if (atual !== null && fim !== atual) return falha(`O último movimento deixa ${fim}, mas o saldo atual é ${atual}`, inicio, fim)
  return { ...base, inicio, fim, ok: true }
}

const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Período da URL: fim nunca depois de hoje, início nunca depois do fim; sem data na URL usa o padrão dado. */
export function periodoDaUrl(de: string | null, ate: string | null, hoje: string, deAntigo: string): { de: string; ate: string } {
  const a0 = ate && DATA.test(ate) ? ate : hoje
  const fim = a0 > hoje ? hoje : a0
  const d0 = de && DATA.test(de) ? de : deAntigo
  return { de: d0 > fim ? fim : d0, ate: fim }
}

/** Dia ('AAAA-MM-DD') de um instante na hora da loja (America/Recife). */
export function diaDaLoja(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** Letras do quadrado do produto sem foto: marca (ou nome) em até 3 letras. */
export function iniciaisDe(descricao: string, marca: string | null): string {
  const base = (marca ?? '').trim() || descricao.trim()
  if (!base) return '—'
  const palavras = base.split(/\s+/).filter(Boolean)
  return (palavras.length === 1 ? palavras[0].slice(0, 3) : palavras.slice(0, 3).map((p) => p[0]).join('')).toUpperCase()
}
