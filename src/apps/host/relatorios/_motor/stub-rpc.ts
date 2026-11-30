// STUB tipado (convenção da Onda 0): o que o motor de relatórios precisa do banco e da sessão
// e ainda não existe em src/lib/rpc/ e src/lib/sessao/. Trocar na junção. Pedidos no relatório do RL-01.
//
// Tudo aqui é LEITURA. Abrir um relatório não grava nada (as consultas reais devem ser funções
// `stable`, que o Postgres impede de alterar dados).

import type { ContextoEmissao, DadosRelatorio, FiltrosRelatorio } from './tipos'
import { dataNaLoja } from './formatos'
import { OPERADORES_EXEMPLO, VENDAS_EXEMPLO, formasDasVendas } from './definicoes/vendas-por-periodo.exemplo'

export interface Operador {
  id: string
  nome: string
}

/**
 * Hora do servidor. A RPC `agora()` já existe (0001_base, liberada para anon e authenticated);
 * falta o wrapper em src/lib/rpc/ (pedido: `agora(): Promise<string>`). Nunca usa o relógio do computador.
 */
export async function agoraDoServidor(): Promise<string> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.rpc('agora')
  if (error || typeof data !== 'string') throw new Error('Sem a hora do servidor')
  return data
}

/**
 * Usuários para o filtro Operador ("lista os usuários cadastrados").
 * Real: leitura de `usuarios` (id, nome), liberada por RLS a todo usuário logado. Stub até a sessão existir.
 */
export async function listarOperadores(): Promise<Operador[]> {
  return OPERADORES_EXEMPLO.map((o) => ({ ...o }))
}

/**
 * Empresa (loja da sessão, tabela `lojas`) e usuário logado, para o cabeçalho.
 * Real: src/lib/sessao/ (pdv-retaguarda) + `lojas` (nome_fantasia, codigo, cidade, uf, cnpj).
 */
export async function contextoDaEmissao(): Promise<Omit<ContextoEmissao, 'emitidoEm'>> {
  return {
    empresa: { nomeFantasia: 'Smoke House Tabacaria', loja: 'PNZ', cidade: 'Petrolina', uf: 'PE', cnpj: null },
    usuario: 'Lucas',
  }
}

/**
 * Vendas por período. Pedido ao pdv-banco (RL-02):
 * `relatorio_vendas_periodo(p_inicio date, p_fim date, p_operador uuid default null)` stable,
 * retorna json `{ formas: [{forma, pagamentos, valor}], vendas: [{data, documento, cliente, operador, forma, total}] }`,
 * recusando fim antes do início e data futura pela hora do servidor.
 */
export async function relatorioVendasPorPeriodo(f: FiltrosRelatorio): Promise<DadosRelatorio> {
  const vendas = VENDAS_EXEMPLO.filter((v) => {
    const dia = dataNaLoja(v.data) ?? ''
    return dia >= f.inicio && dia <= f.fim && (!f.operadorId || v.operadorId === f.operadorId)
  })
  return {
    formas: formasDasVendas(vendas),
    vendas: vendas.map((v) => ({ data: v.data, documento: v.documento, cliente: v.cliente, operador: v.operador, forma: v.forma, total: v.total })),
  }
}
