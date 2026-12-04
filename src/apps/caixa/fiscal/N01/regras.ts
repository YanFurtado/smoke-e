// N01 · regras puras da venda no Cupom fiscal (sem tela, sem banco): rótulos, CPF/CNPJ e o estado das vendas aguardando a SEFAZ.
import { documentoFormatado, numeroNota, rotuloDocumento } from '../_comum/formato'

export interface ProximaNfce {
  serie: number
  numero: number
}

/** Título do cupom na tela: "Cupom fiscal · próxima série 1 · nº 4.823". É só o que o terminal mostra; o número de verdade sai no finalizar_venda. */
export function tituloDoCupom(p: ProximaNfce | null): string {
  return p ? `Cupom fiscal · próxima série ${p.serie} · nº ${numeroNota(p.numero)}` : 'Cupom fiscal'
}

export const soDigitos = (v: string) => v.replace(/\D/g, '')

function digito(base: number[], pesos: number[]): number {
  const soma = base.reduce((acc, n, i) => acc + n * pesos[i], 0)
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

/** Dígitos verificadores de CPF (11) ou CNPJ (14). O banco confere de novo em definir_cpf_nota; aqui só para avisar antes de mandar. */
export function documentoValido(texto: string): boolean {
  const d = soDigitos(texto)
  if (d.length !== 11 && d.length !== 14) return false
  if (/^(\d)\1+$/.test(d)) return false
  const n = d.split('').map(Number)
  if (d.length === 11) {
    const a = digito(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2])
    const b = digito([...n.slice(0, 9), a], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
    return a === n[9] && b === n[10]
  }
  const a = digito(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const b = digito([...n.slice(0, 12), a], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return a === n[12] && b === n[13]
}

/** Máscara enquanto digita: 123.456.789-09 ou 11.222.333/0001-81 (de 12 dígitos para cima é CNPJ). */
export function mascararDocumento(texto: string): string {
  const d = soDigitos(texto).slice(0, 14)
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
  }
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2')
}

/** O documento que vai na nota (o informado na venda ou, sem ele, o do cliente do F1), formatado, com o rótulo do cupom ("CPF na nota"). */
export function documentoDaNota(
  cpfNaNota: string | null | undefined,
  documentoCliente: string | null | undefined,
): { rotulo: string; texto: string } | null {
  const texto = documentoFormatado(cpfNaNota) ?? documentoFormatado(documentoCliente)
  return texto ? { rotulo: `${rotuloDocumento(texto)} na nota`, texto } : null
}

export interface VendaAguardando {
  vendaId: string
  nfceId: string
  serie: number
  numero: number
  total: number
  /** public.nfce.situacao */
  situacao: string
  chave: string | null
  cstat: string | null
  xmotivo: string | null
  /** Última mudança na nota (ISO). */
  atualizadoEm: string | null
  cliente: string | null
}

export type TomPendencia = 'aviso' | 'erro'

export interface SituacaoDaPendencia {
  tom: TomPendencia
  texto: string
  detalhe: string | null
}

/**
 * O que o terminal sabe da nota, sem afirmar além do banco. "Pendente" sem chave nunca chegou à SEFAZ; com chave a resposta não veio e
 * é preciso consultar antes de emitir de novo (P15). Rejeitada e denegada têm saída pela N07 (corrigir e reemitir, abandonar com senha
 * do supervisor, ou o administrador no caso da denegada).
 */
export function situacaoDaPendencia(v: Pick<VendaAguardando, 'situacao' | 'chave' | 'cstat' | 'xmotivo'>): SituacaoDaPendencia {
  const motivo = v.xmotivo ? v.xmotivo.replace(/^Rejeição:\s*/i, '') : null
  switch (v.situacao) {
    case 'rejeitada':
      return { tom: 'erro', texto: v.cstat ? `Rejeitada pela SEFAZ · ${v.cstat}` : 'Rejeitada pela SEFAZ', detalhe: motivo }
    case 'denegada':
      return { tom: 'erro', texto: v.cstat ? `Denegada pela SEFAZ · ${v.cstat}` : 'Denegada pela SEFAZ', detalhe: motivo }
    case 'pendente':
      return v.chave
        ? { tom: 'aviso', texto: 'Enviada, sem resposta da SEFAZ', detalhe: 'Consulte na SEFAZ antes de emitir de novo' }
        : { tom: 'aviso', texto: 'Ainda não enviada à SEFAZ', detalhe: motivo }
    default:
      return { tom: 'aviso', texto: 'Aguardando autorização', detalhe: motivo }
  }
}

/** "1 venda aguardando a SEFAZ" / "3 vendas aguardando a SEFAZ". */
export function textoAguardando(n: number): string {
  return `${n} ${n === 1 ? 'venda aguardando' : 'vendas aguardando'} a SEFAZ`
}
