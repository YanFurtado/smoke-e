// Leituras e gravação da H16, todas pelo contrato do banco (src/lib/rpc).
import { desfazerBaixa, formasPagamentoCaixa, recibo, recibosCliente, type Recibo } from '@/lib/rpc'
import type { ReciboLinha } from '../H14/regras'

export interface DadosRecibo {
  recibo: Recibo
  /** A linha do recibo em recibos_cliente: baixa_id e se ainda pode desfazer (mesmo dia, hora do servidor). */
  linha: ReciboLinha | null
  /** O recibo que este substitui (desfeito), com o motivo e quem desfez. */
  substituido: { id: string; recibo: Recibo } | null
  /** O recibo que substituiu este (quando este foi desfeito). */
  substituidoPor: { id: string; numero: number } | null
  /** Nome da forma → conta onde o dinheiro entrou ("PIX" → "Conta PIX"). */
  contas: Record<string, string>
}

export async function carregarRecibo(clienteId: string, reciboId: string, lojaId: string): Promise<DadosRecibo> {
  const [r, lista, formas] = await Promise.all([
    recibo({ p_recibo_id: reciboId }),
    recibosCliente({ p_cliente_id: clienteId }),
    // o nome da conta é só um complemento: sem ele o recibo abre do mesmo jeito
    formasPagamentoCaixa({ p_loja_id: lojaId }).catch(() => []),
  ])
  const linhas = lista ?? []
  const linha = linhas.find((l) => l.recibo_id === reciboId) ?? null
  const contas: Record<string, string> = {}
  for (const f of formas ?? []) if (f.conta_nome) contas[f.nome] = f.conta_nome

  let substituido: DadosRecibo['substituido'] = null
  if (r.substitui_numero != null) {
    const antigo = linhas.find((l) => Number(l.numero) === Number(r.substitui_numero) && l.desfeito)
    if (antigo) substituido = { id: antigo.recibo_id, recibo: await recibo({ p_recibo_id: antigo.recibo_id }) }
  }
  let substituidoPor: DadosRecibo['substituidoPor'] = null
  if (r.substituido_por_numero != null) {
    const novo = linhas.find((l) => Number(l.numero) === Number(r.substituido_por_numero) && Number(l.substitui_numero) === Number(r.numero))
    if (novo) substituidoPor = { id: novo.recibo_id, numero: Number(novo.numero) }
  }
  return { recibo: r, linha, substituido, substituidoPor, contas }
}

/** Desfaz a baixa (só no mesmo dia, pela data do servidor; com motivo e senha do administrador). */
export async function desfazer(baixaId: string, motivo: string, token: string | null): Promise<void> {
  await desfazerBaixa({ p_baixa_id: baixaId, p_motivo: motivo.trim(), ...(token ? { p_token: token } : {}) })
}
