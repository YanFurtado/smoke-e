// H11 · Rastrear produto: contas e textos puros (sem banco), testados à parte.
// Cada movimento do banco é de um local. A transferência (e a desfeita) gera dois movimentos, um em cada local,
// com a mesma origem; na linha do tempo viram um evento só (Fundo → Frente) e o saldo mostra os dois locais.
import { NOME_LOCAL, type LocalEstoque } from '../_comum/locais'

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

/**
 * Confere os movimentos de cada local entre si e com o saldo atual:
 * - cada linha: saldo depois − saldo antes = quantidade;
 * - a corrente fecha: o saldo depois de uma linha é o saldo antes da seguinte (sem movimento faltando);
 *   conferido sem depender da ordem das linhas, pela diferença entre as listas de saldos antes e depois;
 * - a soma das quantidades leva do saldo inicial ao final;
 * - se o período vai até hoje, o saldo final é o saldo atual do local.
 */
export function conferirSaldos(movs: Movimento[], saldosAtuais: Record<LocalEstoque, number>, ateHoje: boolean): ConferenciaLocal[] {
  return (['frente', 'fundo'] as const).map((local) => conferirLocal(local, movs.filter((m) => m.local === local), saldosAtuais[local], ateHoje))
}

function conferirLocal(local: LocalEstoque, linhas: Movimento[], saldoAtual: number, ateHoje: boolean): ConferenciaLocal {
  const atual = ateHoje ? saldoAtual : null
  const base = { local, movimentos: linhas.length, soma: linhas.reduce((s, m) => s + m.quantidade, 0), atual }
  if (linhas.length === 0) return { ...base, inicio: null, fim: null, ok: true }
  const falha = (erro: string, inicio: number | null = null, fim: number | null = null): ConferenciaLocal => ({ ...base, inicio, fim, ok: false, erro })

  const ruim = linhas.find((m) => m.saldo_depois - m.saldo_antes !== m.quantidade)
  if (ruim) return falha(`O movimento de ${ruim.criado_em.slice(0, 10)} não fecha: ${ruim.saldo_antes} ${ruim.quantidade > 0 ? '+' : '−'} ${Math.abs(ruim.quantidade)} não dá ${ruim.saldo_depois}`)

  // saldos antes − saldos depois (como listas): sobra o saldo inicial; o contrário, o final.
  const dif = new Map<number, number>()
  for (const m of linhas) {
    dif.set(m.saldo_antes, (dif.get(m.saldo_antes) ?? 0) + 1)
    dif.set(m.saldo_depois, (dif.get(m.saldo_depois) ?? 0) - 1)
  }
  const sobraAntes = [...dif].filter(([, n]) => n > 0)
  const sobraDepois = [...dif].filter(([, n]) => n < 0)
  const nAntes = sobraAntes.reduce((s, [, n]) => s + n, 0)
  const nDepois = sobraDepois.reduce((s, [, n]) => s - n, 0)
  let inicio: number
  let fim: number
  if (nAntes === 0 && nDepois === 0) {
    // soma zero: volta ao mesmo saldo; o final é o do movimento mais recente
    const ultimo = linhas.reduce((a, b) => (b.criado_em > a.criado_em ? b : a))
    fim = ultimo.saldo_depois
    inicio = fim
  } else if (nAntes === 1 && nDepois === 1) {
    inicio = sobraAntes[0][0]
    fim = sobraDepois[0][0]
  } else {
    return falha('Falta movimento na linha do tempo: os saldos não se encadeiam')
  }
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
