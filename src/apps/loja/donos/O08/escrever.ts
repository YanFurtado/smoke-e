/*
  Gravações dos Ajustes (O08), por RPC existente (src/lib/rpc/loja.ts): salvar_ajustes_loja e salvar_bairro_entrega.
  O banco pede loja.painel e a loja visível para quem grava. Não existe RPC para apagar bairro: sai da vitrine ao ser pausado.
  Em salvar_ajustes_loja a chave que não vai no p_dados não muda nada (coalesce); `horarios` troca o objeto inteiro,
  por isso a tela manda o que já existia junto com o que mudou.
  Ficou de fora, por exigir autorização de supervisor (config.editar) e não ter card na prévia: salvar_dados_publicos_loja
  (descrição, mapa, nota do Google), que também é do HOST › Configurações.
*/
import { salvarAjustesLoja, salvarBairroEntrega } from '@/lib/rpc'
import type { Json } from '@/lib/supabase/tipos'
import type { DadosAjustes, DadosBairro } from './ajustes'

/** Regras da loja (sigla PNZ ou LEM). */
export async function gravarAjustes(loja: string, dados: DadosAjustes): Promise<void> {
  await salvarAjustesLoja({ p_loja: loja, p_dados: dados as unknown as Json })
}

/** Bairro novo (id null) ou edição, inclusive pausar e reativar. Devolve o id. */
export async function gravarBairro(loja: string, b: DadosBairro): Promise<string> {
  return await salvarBairroEntrega({ p_id: b.id as string, p_loja: loja, p_nome: b.nome, p_taxa: b.taxa, p_ativo: b.ativo })
}
