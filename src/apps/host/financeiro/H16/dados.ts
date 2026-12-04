// Leituras e gravação da H16, todas pelo contrato do banco (src/lib/rpc).
// A linha do recibo em recibos_cliente (1040) traz loja_id, substitui_recibo_id e desfeito_em: o recibo que este substitui e o que o
// substituiu saem pelo id (o número se repete de uma loja para outra), a loja é a do recibo e não a da sessão, e a hora em que a
// baixa foi desfeita é a da baixa, não a que veio dentro do conteúdo do recibo.
import { desfazerBaixa, formasPagamentoCaixa, recibo, recibosCliente, type Recibo } from '@/lib/rpc'
import type { ReciboLinha } from '../H14/regras'

export interface DadosRecibo {
  recibo: Recibo
  /** A linha do recibo em recibos_cliente: baixa_id e se ainda pode desfazer (mesmo dia, hora do servidor). */
  linha: ReciboLinha | null
  /** Loja do recibo (recibos_cliente.loja_id): formas e contas, sigla no cupom e autorizadores. Sem a linha, a loja da sessão. */
  lojaId: string
  /** O recibo que este substitui (desfeito), com o motivo, quem desfez e quando (desfeito_em da linha dele). */
  substituido: { id: string; recibo: Recibo; desfeitoEm: string | null } | null
  /** O recibo que substituiu este (quando este foi desfeito). */
  substituidoPor: { id: string; numero: number } | null
  /** Nome da forma → conta onde o dinheiro entrou ("PIX" → "Conta PIX"). */
  contas: Record<string, string>
}

/** `lojaDaSessao` só vale quando o recibo não aparece na lista do cliente (sem a linha não há loja_id). */
export async function carregarRecibo(clienteId: string, reciboId: string, lojaDaSessao: string): Promise<DadosRecibo> {
  const [r, lista] = await Promise.all([recibo({ p_recibo_id: reciboId }), recibosCliente({ p_cliente_id: clienteId })])
  const linhas = lista ?? []
  const linha = linhas.find((l) => l.recibo_id === reciboId) ?? null
  const lojaId = linha?.loja_id ?? lojaDaSessao

  // O que este recibo substitui e o que o substituiu: por id (substitui_recibo_id), nunca pelo número, que se repete entre lojas.
  const antigo = linha?.substitui_recibo_id ? (linhas.find((l) => l.recibo_id === linha.substitui_recibo_id) ?? null) : null
  const novo = linhas.find((l) => l.substitui_recibo_id === reciboId) ?? null

  const [formas, reciboAntigo] = await Promise.all([
    // o nome da conta é só um complemento: sem ele o recibo abre do mesmo jeito. Formas e contas são as da loja do recibo.
    formasPagamentoCaixa({ p_loja_id: lojaId }).catch(() => []),
    antigo ? recibo({ p_recibo_id: antigo.recibo_id }) : Promise.resolve(null),
  ])
  const contas: Record<string, string> = {}
  for (const f of formas ?? []) if (f.conta_nome) contas[f.nome] = f.conta_nome

  return {
    recibo: r,
    linha,
    lojaId,
    substituido: antigo && reciboAntigo ? { id: antigo.recibo_id, recibo: reciboAntigo, desfeitoEm: antigo.desfeito_em ?? null } : null,
    substituidoPor: novo ? { id: novo.recibo_id, numero: Number(novo.numero) } : null,
    contas,
  }
}

/** Desfaz a baixa (só no mesmo dia, pela data do servidor; com motivo e senha do administrador). */
export async function desfazer(baixaId: string, motivo: string, token: string | null): Promise<void> {
  await desfazerBaixa({ p_baixa_id: baixaId, p_motivo: motivo.trim(), ...(token ? { p_token: token } : {}) })
}
