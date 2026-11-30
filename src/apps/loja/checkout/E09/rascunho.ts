/*
  Rascunho do pedido entre as etapas do checkout (E09 → E10 → E11 → E12).
  Os itens ficam no carrinho da moldura; aqui vai o resto do p_pedido de loja_criar_pedido:
  cliente (E09), entrega (E10), pagamento e observação (E11), uuid_local (evita pedido em dobro).

  sessionStorage, por loja: some quando a aba fecha (dado pessoal não fica no aparelho sem pedido feito).
  Para preencher numa próxima compra, a E12 grava o cliente em localStorage `smokehouse.loja.cliente`
  depois do pedido enviado; a E09 lê de lá quando não há rascunho.
*/
import type { Sigla } from '@/apps/loja/_moldura/contexto'

export interface ClienteRascunho {
  nome: string
  /** Com máscara: "(87) 98841-2207" (o servidor tira o que não é dígito). */
  whatsapp: string
  /** dd/mm/aaaa, como a pessoa digitou */
  nascimento: string
  /** aaaa-mm-dd, o formato de p_pedido.cliente.nascimento */
  nascimentoISO: string
}

export interface RascunhoPedido {
  versao: 1
  sigla: Sigla
  /** p_pedido.uuid_local: o mesmo em todas as tentativas, o servidor não duplica o pedido. */
  uuidLocal: string
  /** Etapas já preenchidas e válidas. */
  etapas: { dados: boolean; entrega: boolean; pagamento: boolean }
  cliente: ClienteRascunho | null
  /** Colaborador do link (E15) quando o checkout começou. */
  colaborador: { id: string; nome: string } | null
  /** Preenchidos pela E10 e E11 (formato do p_pedido). */
  entrega?: Record<string, unknown>
  pagamento?: Record<string, unknown>
  observacao?: string
  atualizadoEm: string
}

export const chaveRascunho = (sigla: Sigla) => `smokehouse.loja.checkout.${sigla}`
export const CHAVE_CLIENTE_SALVO = 'smokehouse.loja.cliente'

function novoUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function lerRascunho(sigla: Sigla): RascunhoPedido | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(chaveRascunho(sigla)) ?? 'null') as RascunhoPedido | null
    return r && r.versao === 1 && r.sigla === sigla && typeof r.uuidLocal === 'string' ? r : null
  } catch {
    return null
  }
}

export function novoRascunho(sigla: Sigla): RascunhoPedido {
  return {
    versao: 1,
    sigla,
    uuidLocal: novoUuid(),
    etapas: { dados: false, entrega: false, pagamento: false },
    cliente: null,
    colaborador: null,
    atualizadoEm: new Date().toISOString(),
  }
}

export function gravarRascunho(r: RascunhoPedido): RascunhoPedido {
  const valor = { ...r, atualizadoEm: new Date().toISOString() }
  try {
    sessionStorage.setItem(chaveRascunho(r.sigla), JSON.stringify(valor))
  } catch {
    /* sem storage: o checkout segue na memória desta página */
  }
  return valor
}

export function apagarRascunho(sigla: Sigla) {
  try {
    sessionStorage.removeItem(chaveRascunho(sigla))
  } catch {
    /* sem storage */
  }
}

/** Cliente de uma compra anterior neste aparelho (gravado pela E12), para preencher. */
export function lerClienteSalvo(): Pick<ClienteRascunho, 'nome' | 'whatsapp' | 'nascimento'> | null {
  try {
    const c = JSON.parse(localStorage.getItem(CHAVE_CLIENTE_SALVO) ?? 'null')
    if (c && typeof c.nome === 'string' && typeof c.whatsapp === 'string' && typeof c.nascimento === 'string') return c
  } catch {
    /* ignora */
  }
  return null
}
