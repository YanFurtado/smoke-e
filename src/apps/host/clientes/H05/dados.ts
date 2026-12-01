// Leituras e gravações da H05, todas pelo contrato do banco (src/lib/rpc). Quem decide é o banco: validações do
// cadastro, saldo do crédito, limite a prazo, parcelas em aberto na exclusão e a senha do administrador.
import {
  agora,
  ajustarCreditoCliente,
  alterarLimitePrazo,
  creditosCliente,
  excluirCliente,
  fichaCliente,
  parcelasCliente,
  salvarCliente,
  type FichaCliente,
  type Retorno,
} from '@/lib/rpc'
import { paraDados, type FormularioCliente } from './regras'

export type MovimentoCredito = Retorno<'creditos_cliente'>[number]
export type ParcelaCliente = Retorno<'parcelas_cliente'>[number]

export interface CadastroCarregado {
  ficha: FichaCliente
  agora: string
}

export async function carregarCadastro(clienteId: string): Promise<CadastroCarregado> {
  const [ficha, a] = await Promise.all([fichaCliente({ p_cliente_id: clienteId }), agora()])
  return { ficha, agora: String(a) }
}

export async function carregarHoje(): Promise<string> {
  return String(await agora())
}

export async function carregarCredito(clienteId: string): Promise<MovimentoCredito[]> {
  return ((await creditosCliente({ p_cliente_id: clienteId })) ?? []).map((m) => ({ ...m, valor: Number(m.valor), saldo_depois: Number(m.saldo_depois) }))
}

/** Parcelas (todas) da venda a prazo; exige financeiro.receber_ver (quem não tem fica sem a lista, não sem a tela). */
export async function carregarParcelas(clienteId: string): Promise<ParcelaCliente[]> {
  return ((await parcelasCliente({ p_cliente_id: clienteId, p_filtro: 'todas' })) ?? []).map((p) => ({ ...p, valor: Number(p.valor) }))
}

/** Cadastro novo (p_id nulo) ou edição. Devolve o id. */
export async function gravarCadastro(clienteId: string | null, f: FormularioCliente): Promise<string> {
  // p_id nulo cria o cliente; o tipo gerado ainda exige texto (pedido de contrato: p_id uuid default null).
  return await salvarCliente({ p_id: clienteId as unknown as string, p_dados: paraDados(f) })
}

export async function gravarAjusteCredito(clienteId: string, tipo: 'adicionar' | 'retirar', valor: number, motivo: string, token: string | null): Promise<void> {
  await ajustarCreditoCliente({ p_cliente_id: clienteId, p_tipo: tipo, p_valor: valor, p_motivo: motivo, ...(token ? { p_token: token } : {}) })
}

/** Devolve o aviso do banco ("Limite abaixo do que o cliente já deve …") ou null. */
export async function gravarLimite(clienteId: string, limite: number, bloqueado: boolean, token: string | null): Promise<string | null> {
  const aviso = await alterarLimitePrazo({ p_cliente_id: clienteId, p_limite: limite, p_bloqueado: bloqueado, ...(token ? { p_token: token } : {}) })
  return aviso ? String(aviso) : null
}

export async function gravarExclusao(clienteId: string, motivo: string, descricao: string, token: string | null): Promise<void> {
  await excluirCliente({ p_cliente_id: clienteId, p_motivo: motivo, ...(descricao.trim() ? { p_descricao: descricao.trim() } : {}), ...(token ? { p_token: token } : {}) })
}
