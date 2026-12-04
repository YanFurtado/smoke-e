// D20b · o que a Sangria para pagar fornecedor pede ao banco (um lugar só, para os testes trocarem).
//   contas_pagar_lista  as contas a pagar em aberto da loja (fornecedor, nota, vencimento, valor, quanto falta)
//   sangria             a mesma RPC da D20, com destino pagamento_fornecedor e a conta a pagar (P9).
// A baixa da conta acontece dentro da transação da sangria, no banco: a conta só sai como paga se a sangria
// for gravada. A RPC é idempotente por p_uuid_local (migração 1010): repetir o mesmo uuid devolve a sangria já
// feita, sem dar baixa na conta duas vezes (ver ../D20/operacao.ts).
import { contasPagarLista, sangria } from '@/lib/rpc'

export interface ContaAPagar {
  id: string
  /** Razão social do fornecedor; null quando a conta não tem fornecedor ligado. */
  fornecedor: string | null
  descricao: string
  /** Número da nota ("NF-e 001.245") ou outro documento. */
  documento: string | null
  valor: number
  pagoValor: number
  /** O que ainda falta pagar (valor − já pago), como o banco calcula. */
  falta: number
  /** 'AAAA-MM-DD' */
  vencimento: string
  vencida: boolean
}

export async function listarContasAPagar(lojaId: string): Promise<ContaAPagar[]> {
  const linhas = await contasPagarLista({ p_loja_id: lojaId, p_situacao: 'aberta' })
  return (linhas ?? []).map((l) => ({
    id: l.id,
    fornecedor: l.fornecedor || null,
    descricao: l.descricao,
    documento: l.documento || null,
    valor: Number(l.valor),
    pagoValor: Number(l.pago_valor),
    falta: Number(l.falta),
    vencimento: String(l.vencimento).slice(0, 10),
    vencida: !!l.vencida,
  }))
}

/** Sangria com destino "Pagamento a fornecedor": grava o movimento no caixa e dá baixa na conta a pagar. `uuidLocal`: um por operação. */
export function lancarSangriaFornecedor(caixaId: string, contaId: string, valor: number, justificativa: string, token: string | null | undefined, uuidLocal: string): Promise<string> {
  return sangria({
    p_caixa_id: caixaId,
    p_valor: valor,
    p_justificativa: justificativa,
    p_destino: 'pagamento_fornecedor',
    p_conta_pagar_id: contaId,
    p_uuid_local: uuidLocal,
    ...(token ? { p_token: token } : {}),
  })
}
