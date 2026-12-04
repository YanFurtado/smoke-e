// D20 · o que Sangria e Suprimento pedem ao banco (um lugar só, para os testes trocarem).
//   resumo_caixa   dinheiro na gaveta (a sangria não passa dele; a regra é do banco) e os movimentos do caixa
//                  (para conferir, depois de resposta perdida, se o envio foi gravado)
//   sangria        valor + justificativa, destino Conta do banco (o pagamento a fornecedor é a D20b)
//   suprimento     valor + justificativa
//   autorizadores  quem pode autorizar (senha do supervisor, D09)
//   autorizar      confere a senha e devolve o token de uso único (2 minutos)
// Caixa, operador e hora são gravados pelo banco (agora() do servidor).
import { autorizadores, autorizar, resumoCaixa, sangria, suprimento } from '@/lib/rpc'
import type { MovimentoLido } from './envio'

export type TipoMovimento = 'sangria' | 'suprimento'

export interface CaixaLido {
  /** Dinheiro na gaveta agora. */
  gaveta: number
  movimentos: MovimentoLido[]
}

export async function lerCaixa(caixaId: string): Promise<CaixaLido> {
  const r = await resumoCaixa({ p_caixa_id: caixaId })
  return {
    gaveta: r.dinheiro_gaveta,
    movimentos: (r.movimentos ?? []).map((m) => ({ id: m.id, tipo: m.tipo, valor: Number(m.valor), justificativa: m.justificativa, destino: m.destino })),
  }
}

export function lancarMovimento(tipo: TipoMovimento, caixaId: string, valor: number, justificativa: string, token?: string | null): Promise<string> {
  const comum = { p_caixa_id: caixaId, p_valor: valor, p_justificativa: justificativa, ...(token ? { p_token: token } : {}) }
  return tipo === 'sangria' ? sangria({ ...comum, p_destino: 'conta_banco' }) : suprimento(comum)
}

export interface Autorizador {
  id: string
  nome: string
  perfil: string
}

export async function listarAutorizadores(acao: string): Promise<Autorizador[]> {
  return (await autorizadores({ p_acao: acao })) ?? []
}

export function pedirToken(acao: string, autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}
