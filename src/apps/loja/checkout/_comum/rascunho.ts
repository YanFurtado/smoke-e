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

/** p_pedido.entrega (E10), mais a taxa (só para o resumo; o servidor recalcula pelo bairro). */
export interface EntregaRascunho {
  tipo: 'retirada' | 'entrega'
  /** Retirada: "O quanto antes (até 20 min)", "Hoje, 18h"… */
  horario?: string
  bairro?: string
  rua?: string
  numero?: string
  complemento?: string
  referencia?: string
  taxa: number
}

export type FormaPagamento = 'pix' | 'credito' | 'debito' | 'carteira' | 'dinheiro'

/** p_pedido.pagamento (E11). Sem boleto (P7). */
export interface PagamentoRascunho {
  forma: FormaPagamento
  parcelas: number
  /** Só no dinheiro; vazio = sem troco. */
  troco_para?: number | null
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
  entrega?: EntregaRascunho
  pagamento?: PagamentoRascunho
  observacao?: string
  /** Última tentativa de envio (ver `prepararTentativa`). */
  tentativa?: { assinatura: string; recusada: boolean }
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

/**
  Falhas em que não dá para saber se o servidor gravou o pedido: a resposta pode ter se perdido depois do commit.
  Qualquer outra resposta do banco (recusa de regra como sem_estoque ou parcelas_invalidas, erro de constraint)
  chega com a transação desfeita: nada foi gravado.
*/
const FALHAS_INCERTAS = new Set(['sem_conexao', 'erro_servidor'])
export const falhaIncerta = (codigo: string | undefined) => codigo === undefined || FALHAS_INCERTAS.has(codigo)

/**
  uuid_local da tentativa de envio. O servidor devolve o pedido que já existe quando recebe o mesmo uuid_local:
  - depois de falha incerta (rede, servidor), o uuid fica mesmo que a pessoa mude algo: se o pedido chegou, o
    servidor devolve ele e não cria um segundo (com duas reservas); a E12 avisa se o total veio diferente;
  - depois de recusa de regra (a transação desfez tudo), mudou algo (itens, dados, entrega, pagamento,
    observação): uuid novo; o mesmo pedido de novo mantém o uuid.
  `assinatura` é o pedido montado sem o uuid_local (assinaturaPedido). A tentativa nasce "não recusada":
  se a aba fechar no meio do envio, vale como incerta.
*/
export function prepararTentativa(r: RascunhoPedido, assinatura: string): RascunhoPedido {
  const t = r.tentativa
  const trocar = !!t && t.recusada === true && t.assinatura !== assinatura
  return { ...r, uuidLocal: trocar ? novoUuid() : r.uuidLocal, tentativa: { assinatura, recusada: false } }
}

/** A última tentativa foi recusada por regra: a próxima, se mudar algo, leva uuid novo. */
export function marcarRecusada(r: RascunhoPedido): RascunhoPedido {
  return r.tentativa ? { ...r, tentativa: { ...r.tentativa, recusada: true } } : r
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

/** Guarda nome, WhatsApp e nascimento para a próxima compra (E12, só com o "sim" da pessoa). */
export function gravarClienteSalvo(c: Pick<ClienteRascunho, 'nome' | 'whatsapp' | 'nascimento'>) {
  try {
    localStorage.setItem(CHAVE_CLIENTE_SALVO, JSON.stringify({ nome: c.nome, whatsapp: c.whatsapp, nascimento: c.nascimento }))
  } catch {
    /* sem storage */
  }
}

export function esquecerClienteSalvo() {
  try {
    localStorage.removeItem(CHAVE_CLIENTE_SALVO)
  } catch {
    /* sem storage */
  }
}
