/*
  Gravações da Agenda (O07), por RPC existente (src/lib/rpc/loja.ts): salvar_evento_agenda e excluir_evento_agenda.
  As duas pedem loja.painel no banco (a mesma permissão de abrir a tela). Edição existe na RPC (p_id), mas a tela não a oferece:
  a prévia só tem agendar e excluir.
*/
import { excluirEventoAgenda, salvarEventoAgenda } from '@/lib/rpc'
import type { Json } from '@/lib/supabase/tipos'
import type { DadosCompromisso } from './agenda'

/** Compromisso novo. Devolve o id. Hora e responsável vazios vão como null (dia todo, sem responsável). */
export async function gravarCompromisso(dados: DadosCompromisso): Promise<string> {
  const p_dados = { titulo: dados.titulo, tipo: dados.tipo, data: dados.data, hora: dados.hora || null, loja: dados.loja, responsavel: dados.responsavel || null }
  return await salvarEventoAgenda({ p_id: null as unknown as string, p_dados: p_dados as unknown as Json })
}

/** Exclui o compromisso (o banco não reclama se ele já não existe). */
export async function excluirCompromisso(id: string): Promise<void> {
  await excluirEventoAgenda({ p_id: id })
}
