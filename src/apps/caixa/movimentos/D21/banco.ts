// D21 · o que o Crédito do cliente no caixa pede ao banco (um lugar só, para os testes trocarem).
//   ficha_cliente           saldo de crédito do cliente escolhido
//   formas_pagamento_caixa  formas em que o caixa recebeu (sem PRAZO e sem Crédito do cliente)
//   autorizadores           administradores que podem autorizar (caixa.credito_cliente pede a senha do administrador)
//   autorizar               confere a senha e devolve o token de uso único
//   lancar_credito_cliente  valor vira saldo do cliente e entra no fechamento daquele caixa (em dinheiro, na gaveta).
//                           Leva p_uuid_local (migração 1010): o mesmo uuid em toda nova tentativa da mesma operação, e o banco
//                           devolve o lançamento já feito em vez de creditar de novo (ver ../D20/operacao.ts).
import { autorizadores, autorizar, fichaCliente, formasPagamentoCaixa, lancarCreditoCliente } from '@/lib/rpc'

export const PERMISSAO = 'caixa.credito_cliente'

export async function lerSaldo(clienteId: string): Promise<number> {
  return Number((await fichaCliente({ p_cliente_id: clienteId })).credito_saldo ?? 0)
}

export interface FormaRecebimento {
  id: string
  nome: string
  tipo: string
}

export async function lerFormas(lojaId: string): Promise<FormaRecebimento[]> {
  const formas = (await formasPagamentoCaixa({ p_loja_id: lojaId })) ?? []
  return formas
    .filter((f) => f.tipo !== 'prazo' && f.tipo !== 'credito_cliente')
    .sort((a, b) => a.ordem - b.ordem)
    .map((f) => ({ id: f.id, nome: f.nome, tipo: f.tipo }))
}

export interface Administrador {
  id: string
  nome: string
  perfil: string
}

export async function listarAdministradores(): Promise<Administrador[]> {
  return (await autorizadores({ p_acao: PERMISSAO })) ?? []
}

export function pedirToken(autorizadorId: string, senha: string, motivo: string): Promise<string> {
  return autorizar({ p_acao: PERMISSAO, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: motivo })
}

export function lancar(d: { caixaId: string; clienteId: string; valor: number; formaId: string; observacao?: string; token?: string | null; uuidLocal: string }): Promise<string> {
  return lancarCreditoCliente({
    p_caixa_id: d.caixaId,
    p_cliente_id: d.clienteId,
    p_valor: d.valor,
    p_forma_id: d.formaId,
    p_uuid_local: d.uuidLocal,
    ...(d.observacao ? { p_observacao: d.observacao } : {}),
    ...(d.token ? { p_token: d.token } : {}),
  })
}
