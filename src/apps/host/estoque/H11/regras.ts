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
 * - a corrente fecha, na ordem do horário: o saldo depois de um movimento é o saldo antes do seguinte, sem
 *   movimento faltando. Só movimentos do mesmo horário podem trocar de lugar para fechar a corrente;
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

/** Ordem que encadeia os movimentos do mesmo horário a partir do saldo corrente (null = livre); null se não há. */
function encadear(restantes: Movimento[], corrente: number | null, ate: Movimento[] = []): Movimento[] | null {
  if (restantes.length === 0) return ate
  for (let i = 0; i < restantes.length; i++) {
    const m = restantes[i]
    if (corrente !== null && m.saldo_antes !== corrente) continue
    const r = encadear([...restantes.slice(0, i), ...restantes.slice(i + 1)], m.saldo_depois, [...ate, m])
    if (r) return r
  }
  return null
}

/** Grupo grande demais para tentar todas as ordens: só vale na ordem em que veio. */
function naOrdemDada(g: Movimento[], corrente: number | null): Movimento[] | null {
  let c = corrente
  for (const m of g) {
    if (c !== null && m.saldo_antes !== c) return null
    c = m.saldo_depois
  }
  return g
}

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

  // Do mais velho ao mais novo (a RPC devolve do mais novo ao mais velho). Grupos de mesmo horário podem se reordenar.
  const ordenadas = linhas
    .map((m, i) => ({ m, i, t: instanteEmMicros(m.criado_em) }))
    .sort((a, b) => a.t - b.t || b.i - a.i)
  const grupos: Movimento[][] = []
  let ultimoT: number | null = null
  for (const { m, t } of ordenadas) {
    if (t === ultimoT) grupos[grupos.length - 1].push(m)
    else grupos.push([m])
    ultimoT = t
  }
  const cadeia: Movimento[] = []
  let corrente: number | null = null
  for (const g of grupos) {
    const ordem: Movimento[] | null = g.length <= 8 ? encadear(g, corrente) : naOrdemDada(g, corrente)
    if (!ordem) {
      const p = g[0]
      return falha(
        corrente === null
          ? `Os movimentos de ${p.criado_em.slice(0, 16).replace('T', ' ')} não se encadeiam`
          : `Falta movimento na linha do tempo: depois de ${corrente} vem um movimento que parte de ${p.saldo_antes} (${p.criado_em.slice(0, 16).replace('T', ' ')})`,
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
