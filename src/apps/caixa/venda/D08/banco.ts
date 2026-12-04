// D08 · o que a venda a prazo lê do banco (um lugar só, para os testes trocarem). A gravação é do finalizar_venda (D07/banco.ts).
//   hoje()                    dia do servidor (fuso da loja): base do 1º vencimento e da janela de 120 dias
//   ficha_cliente             limite, em aberto, disponível, bloqueio a prazo, bloqueio de vendas e parcela vencida (clientes.ver)
//   configuracoes (leitura)   vencimento padrão e máximo de parcelas da loja (a RLS libera como na D07 e na D12)
import { fichaCliente, hoje } from '@/lib/rpc'
import type { PrazoDoCliente } from './calculo'

export interface ConfigPrazo {
  /** Dias de hoje até o vencimento sugerido (Configurações › Vencimento padrão). */
  vencimentoDias: number
  /** Parcelas que a loja aceita (1 = só vencimento único; até 3). */
  maxParcelas: number
}

/** Sem leitura (RLS, rede), valem os padrões da especificação; o banco recusa o que a loja não aceita. */
export const CONFIG_PRAZO_PADRAO: ConfigPrazo = { vencimentoDias: 30, maxParcelas: 3 }

export async function lerConfigPrazo(lojaId: string): Promise<ConfigPrazo> {
  try {
    const { supabase } = await import('@/lib/supabase/cliente')
    const { data, error } = await supabase.from('configuracoes').select('prazo_vencimento_dias, prazo_max_parcelas').eq('loja_id', lojaId).maybeSingle()
    if (error || !data) return CONFIG_PRAZO_PADRAO
    const r = data as { prazo_vencimento_dias?: number | string | null; prazo_max_parcelas?: number | string | null }
    const dias = Number(r.prazo_vencimento_dias)
    const max = Number(r.prazo_max_parcelas)
    return {
      vencimentoDias: Number.isInteger(dias) && dias >= 1 && dias <= 120 ? dias : CONFIG_PRAZO_PADRAO.vencimentoDias,
      maxParcelas: Number.isInteger(max) && max >= 1 && max <= 3 ? max : CONFIG_PRAZO_PADRAO.maxParcelas,
    }
  } catch {
    return CONFIG_PRAZO_PADRAO
  }
}

export async function lerPrazoDoCliente(clienteId: string): Promise<PrazoDoCliente> {
  const f = await fichaCliente({ p_cliente_id: clienteId })
  return {
    limite: Number(f.prazo.limite),
    emAberto: Number(f.prazo.em_aberto),
    disponivel: Number(f.prazo.disponivel),
    bloqueadoPrazo: !!f.prazo.bloqueado,
    clienteBloqueado: !!f.bloqueado,
    vencido: !!f.prazo.vencido,
  }
}

/** Dia de hoje no servidor ('AAAA-MM-DD'). */
export async function lerHoje(): Promise<string> {
  return String(await hoje()).slice(0, 10)
}
