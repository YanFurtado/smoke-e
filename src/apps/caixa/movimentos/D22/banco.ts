// D22 · o que o Fechamento de caixa pede ao banco (um lugar só, para os testes trocarem).
//   resumo_caixa        valores do sistema (por forma, DAV, NFC-e, gaveta, divergências, vendas abertas)
//   vendas_abertas      qual venda está aberta no terminal ("Venda 2 do DAV está aberta")
//   configuracoes       fechamento cego ligado na loja (leitura liberada pela RLS)
//   fechar_caixa        fecha com a hora do servidor; recusa "Há venda em andamento"
//   lancar_divergencia  forma, valor contado, motivo, observação; quem e quando ficam no banco
import { fecharCaixa, lancarDivergencia, resumoCaixa, vendasAbertas, type ResumoCaixa } from '@/lib/rpc'

export type { ResumoCaixa }

export function lerResumo(caixaId: string): Promise<ResumoCaixa> {
  return resumoCaixa({ p_caixa_id: caixaId })
}

export interface VendaAberta {
  tipo: 'dav' | 'nfce'
  posicao: number
  qtdItens: number
}

/** Vendas abertas com itens no terminal, nos dois aplicativos. */
export async function lerVendasAbertas(terminalId: string): Promise<VendaAberta[]> {
  const [dav, nfce] = await Promise.all([
    vendasAbertas({ p_terminal_id: terminalId, p_tipo: 'dav' }),
    vendasAbertas({ p_terminal_id: terminalId, p_tipo: 'nfce' }),
  ])
  const comItens = (tipo: 'dav' | 'nfce') => (v: { posicao: number; qtd_itens: number; credito_troca: number }) =>
    v.qtd_itens > 0 || v.credito_troca > 0 ? [{ tipo, posicao: v.posicao, qtdItens: v.qtd_itens }] : []
  return [...(dav ?? []).flatMap(comItens('dav')), ...(nfce ?? []).flatMap(comItens('nfce'))]
}

/** HOST › Regras do caixa › Fechamento cego (desligado por padrão). */
export async function lerFechamentoCego(lojaId: string): Promise<boolean> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.from('configuracoes').select('fechamento_cego').eq('loja_id', lojaId).maybeSingle()
  if (error) throw error
  return !!(data as { fechamento_cego?: boolean } | null)?.fechamento_cego
}

/** Fecha o caixa. Fechamento cego: o que o operador contou em cada forma ({ forma_id: valor }). */
export function fechar(caixaId: string, informados?: Record<string, number>): Promise<ResumoCaixa> {
  return fecharCaixa({ p_caixa_id: caixaId, ...(informados ? { p_valores_informados: informados } : {}) })
}

export function lancar(caixaId: string, d: { formaId: string; valorContado: number; motivo: string; observacao?: string }): Promise<string> {
  return lancarDivergencia({
    p_caixa_id: caixaId,
    p_forma_id: d.formaId,
    p_valor_contado: d.valorContado,
    p_motivo: d.motivo,
    ...(d.observacao ? { p_observacao: d.observacao } : {}),
  })
}
