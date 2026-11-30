// O que o motor de relatórios lê do banco. Parte já é real (hora do servidor, dados da loja);
// o que ainda não existe no banco é STUB tipado com dados de exemplo (convenção da Onda 0), trocado na junção.
// Pedidos no relatório do RL-01.
//
// Tudo aqui é LEITURA. Abrir um relatório não grava nada (as consultas reais devem ser funções
// `stable`, que o Postgres impede de alterar dados).

import type { DadosRelatorio, EmpresaEmissora, FiltrosRelatorio } from './tipos'
import { dataNaLoja } from './formatos'
import { OPERADORES_EXEMPLO, VENDAS_EXEMPLO, formasDasVendas } from './definicoes/vendas-por-periodo.exemplo'

export interface Operador {
  id: string
  nome: string
}

/** Loja de trabalho da sessão (src/lib/sessao). */
export interface LojaDaSessao {
  id: string
  sigla: string
  nome: string
  uf: string
  cidade: string | null
}

/**
 * Hora do servidor: `agora()` pelo wrapper da sessão (pdv-retaguarda). Nunca o relógio do computador.
 * Import tardio: o cliente do Supabase só carrega quando a tela abre.
 */
export async function agoraDoServidor(): Promise<string> {
  const { agoraServidor } = await import('@/lib/sessao')
  const agora = await agoraServidor()
  if (typeof agora !== 'string' || !agora) throw new Error('Sem a hora do servidor')
  return agora
}

/**
 * Nome fantasia e CNPJ da loja para o cabeçalho (leitura de `lojas`, liberada por RLS às lojas visíveis).
 * Sem a leitura, fica o nome curto da loja e "CNPJ a informar".
 */
export async function empresaDaLoja(loja: LojaDaSessao): Promise<EmpresaEmissora> {
  const base: EmpresaEmissora = { nomeFantasia: loja.nome, loja: loja.sigla, cidade: loja.cidade ?? '', uf: loja.uf, cnpj: null }
  try {
    const { supabase } = await import('@/lib/supabase/cliente')
    const { data, error } = await supabase.from('lojas').select('nome_fantasia, cnpj').eq('id', loja.id).limit(1)
    const linha = !error && Array.isArray(data) ? (data[0] as { nome_fantasia?: string; cnpj?: string | null } | undefined) : undefined
    return linha ? { ...base, nomeFantasia: linha.nome_fantasia || base.nomeFantasia, cnpj: linha.cnpj ?? null } : base
  } catch {
    return base
  }
}

/**
 * STUB. Usuários para o filtro Operador ("lista os usuários cadastrados").
 * Real: leitura de `usuarios` (id, nome), liberada por RLS a todo usuário logado. Fica no exemplo enquanto
 * os dados dos relatórios também são de exemplo (os ids precisam bater com as vendas de exemplo).
 */
export async function listarOperadores(): Promise<Operador[]> {
  return OPERADORES_EXEMPLO.map((o) => ({ ...o }))
}

/**
 * STUB. Vendas por período. Pedido ao pdv-banco (RL-02):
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
