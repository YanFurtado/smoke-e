// Onde a H03 lê e escreve. Real: RPCs do contrato (hoje, caixas_do_dia, resumo_caixa, relatorio,
// desfazer_divergencia) e o canal de tempo real da loja; testes e vitrine trocam por memória com usarFonteH03().
// Tela só de leitura: a única gravação é desfazer a divergência (RPC, com a data do servidor e a permissão no banco).
import { caixasDoDia, desfazerDivergencia, hoje, relatorio, resumoCaixa, type ResumoCaixa } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'

export type SituacaoCaixa = 'aberto' | 'fechado' | 'fechado_automaticamente'

export interface CaixaDoDia {
  id: string
  terminal: number
  operadorId: string
  operador: string
  abertoEm: string
  fechadoEm: string | null
  /** Vendido do caixa (PRAZO líquido incluído), como o banco calcula. */
  vendido: number
  situacao: SituacaoCaixa
  temDivergencia: boolean
}

export interface FonteH03 {
  /** Dia de hoje no fuso da loja ('AAAA-MM-DD'), pelo servidor. */
  hoje(): Promise<string>
  /** Caixas do dia escolhido (e os abertos, só se for hoje). */
  caixas(lojaId: string, dia: string): Promise<CaixaDoDia[]>
  /** Conferência e comprovante do caixa (resumo_caixa). */
  resumo(caixaId: string): Promise<ResumoCaixa>
  /**
   * Total dos caixas no relatório Vendas por período do dia (totais.total_caixa, 1030): só as vendas de caixa, sem o pedido do
   * site (que não passa por caixa). É o que a soma da coluna Vendido tem que igualar. Sem o campo, lança: não dá para conferir.
   */
  totalVendasPorPeriodo(lojaId: string, dia: string): Promise<number>
  /** Nome fantasia da loja para o comprovante (HOST › Empresa). */
  fantasia(lojaId: string): Promise<string>
  /** Desfaz uma divergência (RPC: só no mesmo dia do servidor, com permissão ou token de quem tem). */
  desfazer(p: { divergenciaId: string; motivo?: string; token: string | null }): Promise<void>
  /** Avisa quando muda venda ou caixa da loja (tempo real). Devolve o cancelamento. */
  assinar(lojaId: string, aoMudar: () => void): () => void
}

type LinhaCaixa = { id: string; terminal: number; operador_id: string; operador: string; aberto_em: string; fechado_em: string | null; vendido: number; situacao: string; tem_divergencia: boolean }

export function deLinhaDoBanco(l: LinhaCaixa): CaixaDoDia {
  return {
    id: l.id,
    terminal: Number(l.terminal),
    operadorId: l.operador_id,
    operador: l.operador,
    abertoEm: l.aberto_em,
    // o contrato tipa fechado_em como texto, mas o caixa aberto vem sem ele
    fechadoEm: l.fechado_em || null,
    vendido: Number(l.vendido),
    situacao: l.situacao === 'aberto' ? 'aberto' : l.situacao === 'fechado_automaticamente' ? 'fechado_automaticamente' : 'fechado',
    temDivergencia: !!l.tem_divergencia,
  }
}

export const fonteReal: FonteH03 = {
  async hoje() {
    return String(await hoje()).slice(0, 10)
  },
  async caixas(lojaId, dia) {
    const linhas = (await caixasDoDia({ p_loja_id: lojaId, p_data: dia })) as unknown as LinhaCaixa[]
    return linhas.map(deLinhaDoBanco)
  },
  resumo(caixaId) {
    return resumoCaixa({ p_caixa_id: caixaId })
  },
  async totalVendasPorPeriodo(lojaId, dia) {
    const r = await relatorio({ p_codigo: 'vendas_periodo', p_loja_id: lojaId, p_de: dia, p_ate: dia })
    // Não cai para totais.total: ele soma também o pedido do site e acusaria diferença que não existe entre os caixas.
    const caixa = r.totais?.total_caixa
    if (caixa == null || Number.isNaN(Number(caixa))) throw new Error('O relatório não trouxe o total dos caixas')
    return Number(caixa)
  },
  async fantasia(lojaId) {
    const { data } = await supabase.from('lojas').select('nome_fantasia').eq('id', lojaId).maybeSingle()
    return (data as { nome_fantasia?: string | null } | null)?.nome_fantasia || 'Smoke House'
  },
  async desfazer({ divergenciaId, motivo, token }) {
    await desfazerDivergencia({
      p_divergencia_id: divergenciaId,
      ...(motivo ? { p_motivo: motivo } : {}),
      ...(token ? { p_token: token } : {}),
    })
  },
  assinar(lojaId, aoMudar) {
    const canal = supabase.channel(`h03:${lojaId}:${Math.random().toString(36).slice(2, 8)}`)
    for (const tabela of ['vendas', 'caixas']) {
      canal.on('postgres_changes' as never, { event: '*', schema: 'public', table: tabela, filter: `loja_id=eq.${lojaId}` } as never, aoMudar as never)
    }
    canal.subscribe()
    return () => {
      void supabase.removeChannel(canal)
    }
  },
}

let atual: FonteH03 = fonteReal
export const fonteH03 = (): FonteH03 => atual
export function usarFonteH03(f?: FonteH03) {
  atual = f ?? fonteReal
}
