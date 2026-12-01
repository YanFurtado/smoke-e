// Formatos e regras de tela do F1 (D13). As regras de verdade (busca, etiquetas, bloqueio) são do banco;
// aqui só o que a tela mostra enquanto espera a resposta e como escreve cada dado.
import type { Etiqueta } from '@/lib/rpc/tipos-retorno'

export type TipoBusca = 'cpf' | 'cnpj' | 'telefone' | 'nome' | 'recentes'

export const ROTULO_TIPO: Record<Exclude<TipoBusca, 'recentes'>, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  telefone: 'Telefone',
  nome: 'Nome',
}

export const ROTULO_ETIQUETA: Record<Etiqueta, string> = {
  vip: 'VIP',
  recorrente: 'Recorrente',
  sumido: 'Sumido',
  inativo: 'Inativo',
  novo: 'Cliente novo',
  aniversario: 'Aniversário',
}

export function soDigitos(texto: string): string {
  return texto.replace(/\D/g, '')
}

/** Mesma conta de interno.cpf_valido (0001_base.sql). */
export function cpfValido(texto: string): boolean {
  const d = soDigitos(texto)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const digito = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10])
}

/**
 * O que foi digitado, pela mesma regra de buscar_clientes (0500_clientes.sql): só números e pontuação com
 * 14 dígitos = CNPJ, 11 dígitos com CPF válido = CPF, outros números = Telefone, resto = Nome.
 * A etiqueta usa a resposta do banco quando há resultado; esta função cobre a espera e a lista vazia.
 */
export function tipoDigitado(texto: string): TipoBusca {
  const t = texto.trim()
  if (t === '') return 'recentes'
  const d = soDigitos(t)
  if (d && /^[\d\s().\-/]+$/.test(t)) {
    if (d.length === 14) return 'cnpj'
    if (d.length === 11 && cpfValido(d)) return 'cpf'
    return 'telefone'
  }
  return 'nome'
}

/** "87988412207" → "(87) 98841-2207"; "8738611234" → "(87) 3861-1234". */
export function telefoneFormatado(telefone: string | null | undefined): string {
  const d = soDigitos(telefone ?? '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return d
}

/** "2024-03-12" → "12/03/2024" (data sem hora: não passa por fuso). */
export function dataCurta(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

const DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Recife' })

/** Data e hora do banco → "21/11" no fuso da loja. */
export function diaMes(dataHora: string): string {
  const d = new Date(dataHora)
  return Number.isNaN(d.getTime()) ? '' : DIA_MES.format(d)
}

/** Número do DAV/NFC-e com 6 dígitos: 1431 → "001431". */
export function numeroVenda(n: number): string {
  return String(n).padStart(6, '0')
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter((p) => !['da', 'das', 'de', 'do', 'dos', 'e'].includes(p.toLowerCase()))
  const primeira = partes[0]?.[0] ?? ''
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : ''
  return (primeira + ultima).toUpperCase()
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome
}

/** Aviso de aniversário da ficha (até 7 dias). Sem a data: no F1 o nascimento não aparece. */
export function avisoAniversario(nome: string, aniversario: { dias: number; completa: number } | null): { titulo: string; texto: string } | null {
  if (!aniversario || aniversario.dias > 7 || aniversario.dias < 0) return null
  const anos = `Completa ${aniversario.completa} ${aniversario.completa === 1 ? 'ano' : 'anos'}`
  if (aniversario.dias === 0) return { titulo: `Hoje é aniversário de ${primeiroNome(nome)}`, texto: anos }
  return { titulo: `Aniversário em ${aniversario.dias} ${aniversario.dias === 1 ? 'dia' : 'dias'}`, texto: anos }
}
