// Regras de tela da H17 (as de verdade estão em salvar_forma_pagamento). Boleto e carnê não existem.
import type { ContaH17, DadosForma, FormaH17, TipoForma } from './fonte'

export const TIPOS: { id: Exclude<TipoForma, 'prazo' | 'credito_cliente'>; rotulo: string }[] = [
  { id: 'credito', rotulo: 'Crédito' },
  { id: 'debito', rotulo: 'Débito' },
  { id: 'pix', rotulo: 'PIX' },
  { id: 'dinheiro', rotulo: 'Dinheiro' },
  { id: 'vale', rotulo: 'Vale' },
  { id: 'outro', rotulo: 'Outro' },
]

export function rotuloTipo(t: TipoForma): string {
  if (t === 'prazo') return 'PRAZO'
  if (t === 'credito_cliente') return 'Crédito do cliente'
  return TIPOS.find((x) => x.id === t)?.rotulo ?? t
}

export const PEDE_CONTA: TipoForma[] = ['credito', 'debito', 'pix']
export const DIAS_RECEBE = [0, 1, 2, 7, 14, 15, 28, 30, 31, 45, 60]
export const PARCELAS = [2, 3, 4, 5, 6, 10, 12]

export function textoRecebe(d: number): string {
  if (d === 0) return 'Na hora'
  return d === 1 ? '1 dia' : `${d} dias`
}

export function textoTaxa(t: number): string {
  return `${t.toFixed(2).replace('.', ',')}%`
}

export function textoParcelamento(f: Pick<FormaH17, 'permite_parcelar' | 'max_parcelas'>): string {
  return f.permite_parcelar && f.max_parcelas > 1 ? `Até ${f.max_parcelas}x` : 'Não'
}

export function textoConta(f: Pick<FormaH17, 'maquininha' | 'conta_id'>, contas: ContaH17[]): string {
  if (f.conta_id) return contas.find((c) => c.id === f.conta_id)?.nome ?? '—'
  return f.maquininha?.trim() || '—'
}

export interface FormForma {
  tipo: Exclude<TipoForma, 'prazo' | 'credito_cliente'>
  nome: string
  /** 'conta:<id>' | 'maq:<nome>' | 'nova' | '' */
  destino: string
  novaMaquininha: string
  taxa: string
  recebe: number
  troco: boolean
  parcelar: boolean
  parcelas: number
  ativa: boolean
}

/**
 * "Ao abrir e ao escolher o tipo, o resto se ajusta": Crédito liga parcelamento e põe 30 dias; Débito 1 dia;
 * PIX e Dinheiro na hora; Dinheiro aceita troco e vai para o caixa da loja.
 */
export function ajustarAoTipo(f: FormForma, tipo: FormForma['tipo'], contas: ContaH17[]): FormForma {
  const caixa = contas.find((c) => c.ativa && c.tipo === 'caixa')
  const pix = contas.find((c) => c.ativa && c.tipo === 'pix')
  const base = { ...f, tipo }
  switch (tipo) {
    case 'credito':
      return { ...base, recebe: 30, troco: false, parcelar: true, parcelas: Math.max(2, f.parcelas || 3), destino: f.destino.startsWith('conta:') ? '' : f.destino }
    case 'debito':
      return { ...base, recebe: 1, troco: false, parcelar: false, destino: f.destino.startsWith('conta:') ? '' : f.destino }
    case 'pix':
      return { ...base, recebe: 0, troco: false, parcelar: false, destino: pix ? `conta:${pix.id}` : f.destino }
    case 'dinheiro':
      return { ...base, recebe: 0, troco: true, parcelar: false, destino: caixa ? `conta:${caixa.id}` : f.destino }
    default:
      return { ...base, recebe: 0, troco: false, parcelar: false, destino: f.destino || (caixa ? `conta:${caixa.id}` : '') }
  }
}

export function formVazio(contas: ContaH17[]): FormForma {
  const f: FormForma = { tipo: 'credito', nome: '', destino: '', novaMaquininha: '', taxa: '0', recebe: 0, troco: false, parcelar: false, parcelas: 3, ativa: true }
  return ajustarAoTipo(f, 'credito', contas)
}

export function formDe(x: FormaH17): FormForma {
  return {
    tipo: x.tipo as FormForma['tipo'],
    nome: x.nome,
    destino: x.conta_id ? `conta:${x.conta_id}` : x.maquininha ? `maq:${x.maquininha}` : '',
    novaMaquininha: '',
    taxa: String(x.taxa_pct).replace('.', ','),
    recebe: x.recebe_em_dias,
    troco: x.aceita_troco,
    parcelar: x.permite_parcelar,
    parcelas: Math.max(2, x.max_parcelas),
    ativa: x.ativa,
  }
}

export function lerTaxa(t: string): number | null {
  const s = t.trim().replace(',', '.')
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null
  const n = Number(s)
  return n >= 0 && n <= 30 ? n : null
}

export type ErrosForma = Partial<Record<'nome' | 'destino' | 'taxa' | 'geral', string>>

export function validar(f: FormForma, formas: FormaH17[], idAtual: string | null): ErrosForma {
  const e: ErrosForma = {}
  const nome = f.nome.trim()
  if (!nome) e.nome = 'Informe o nome no caixa'
  const d = destino(f)
  if (PEDE_CONTA.includes(f.tipo) && !d.conta_id && !d.maquininha) e.destino = 'Crédito, Débito e PIX pedem a maquininha ou a conta'
  if (f.destino === 'nova' && !f.novaMaquininha.trim()) e.destino = 'Informe o nome da maquininha'
  if (lerTaxa(f.taxa) == null) e.taxa = 'Taxa numérica entre 0 e 30%'
  // Igual ao índice do banco: nome (sem diferença de maiúsculas) + conta (sem conta conta como uma só).
  if (nome && formas.some((x) => x.id !== idAtual && x.nome.trim().toLowerCase() === nome.toLowerCase() && (x.conta_id ?? null) === d.conta_id)) {
    e.nome = 'Já existe forma com esse nome e conta'
  }
  return e
}

export function destino(f: FormForma): { conta_id: string | null; maquininha: string | null } {
  if (f.destino.startsWith('conta:')) return { conta_id: f.destino.slice(6), maquininha: null }
  if (f.destino.startsWith('maq:')) return { conta_id: null, maquininha: f.destino.slice(4) }
  if (f.destino === 'nova') return { conta_id: null, maquininha: f.novaMaquininha.trim() || null }
  return { conta_id: null, maquininha: null }
}

export function dadosDe(f: FormForma): DadosForma {
  const d = destino(f)
  return {
    tipo: f.tipo,
    nome: f.nome.trim(),
    maquininha: d.maquininha,
    conta_id: d.conta_id,
    taxa_pct: lerTaxa(f.taxa) ?? 0,
    recebe_em_dias: f.recebe,
    aceita_troco: f.troco,
    permite_parcelar: f.parcelar,
    max_parcelas: f.parcelar ? f.parcelas : 1,
    ativa: f.ativa,
  }
}

export function campoDoErro(codigo: string): keyof ErrosForma {
  if (codigo === 'nome_obrigatorio' || codigo === 'forma_repetida') return 'nome'
  if (codigo === 'conta_obrigatoria') return 'destino'
  if (codigo === 'taxa_invalida') return 'taxa'
  return 'geral'
}
