/*
  Gravações da Equipe (O06), todas por RPC existente (src/lib/rpc/loja.ts): salvar_colaborador, salvar_tarefa e pagar_comissoes.
  O banco recusa quem não tem loja.equipe; a tela só esconde os botões.
  Cuidado com o formato (supabase/migrations/0900_loja.sql): em salvar_colaborador, `nome` e `slug` entram sempre na edição
  (sem slug o banco refaz o link a partir do nome) e chave que não vai no p_dados não muda nada.
*/
import { pagarComissoes, salvarColaborador, salvarTarefa } from '@/lib/rpc'
import type { Json } from '@/lib/supabase/tipos'
import type { DadosColaborador } from './equipe'

/** Novo colaborador (id null) ou edição. Devolve o id. */
export async function gravarColaborador(id: string | null, dados: DadosColaborador): Promise<string> {
  return await salvarColaborador({ p_id: id as string, p_dados: dados as unknown as Json })
}

/** Nova tarefa para o colaborador. Devolve o id da tarefa. */
export async function gravarTarefa(colaboradorId: string, texto: string): Promise<string> {
  return await salvarTarefa({ p_id: null as unknown as string, p_colaborador_id: colaboradorId, p_texto: texto })
}

/** Exclui a tarefa. */
export async function excluirTarefa(colaboradorId: string, tarefaId: string): Promise<void> {
  await salvarTarefa({ p_id: tarefaId, p_colaborador_id: colaboradorId, p_texto: '', p_excluir: true })
}

/** Marca como pagas as comissões a receber do colaborador. Devolve o total pago (o banco soma na hora de pagar). */
export async function pagarComissoesDe(colaboradorId: string): Promise<number> {
  return await pagarComissoes({ p_colaborador_id: colaboradorId })
}
