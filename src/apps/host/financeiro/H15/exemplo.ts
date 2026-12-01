// Dados de exemplo da H15 (os do desenho no FigCraft: Rafael Coelho Nunes), só para os testes e a vitrine.
// Hoje = 24/11/2026. As parcelas 3/3 do DAV 004517 e 2/3 do DAV 004702 estão vencidas: juntas devem R$ 318,76
// (110,00 + 2,20 + 1,36 e 200,00 + 4,00 + 1,20), o exemplo da especificação.
//
// simularExemplo imita public.simular_baixa (supabase/migrations/0600_prazo.sql, interno.alocar_baixa): multa e juros
// de todas as parcelas primeiro (da mais antiga para a mais nova), depois o principal (da mais antiga para a mais
// nova), o desconto abate o principal que sobrou e dispensar zera multa e juros. É o servidor de mentira dos testes
// e das capturas; quem manda de verdade é o SQL.
import type { Retorno, SimulacaoBaixa } from '@/lib/rpc'
import { respostaParcelas } from '../H14/exemplo'
import type { Parcela } from '../H14/regras'

export { AGORA_EXEMPLO, CLIENTE_ID, EXTRATO_EXEMPLO } from '../H14/exemplo'

export const PARCELAS_ABERTAS: Parcela[] = respostaParcelas({ p_filtro: 'aberto' })
export const [PARCELA_VENCIDA_1, PARCELA_VENCIDA_2] = respostaParcelas({ p_filtro: 'vencidas' })
/** As duas vencidas (3/3 do DAV 004517 e 2/3 do DAV 004702), as marcadas do desenho. */
export const IDS_VENCIDAS = [PARCELA_VENCIDA_1.titulo_id, PARCELA_VENCIDA_2.titulo_id].sort()

/** O servidor depois de uma baixa de R$ 300,00 nas duas vencidas: a 3/3 quitou e a 2/3 ficou com R$ 18,76. */
export const PARCELAS_DEPOIS_DA_BAIXA: Parcela[] = PARCELAS_ABERTAS.filter((p) => p.titulo_id !== PARCELA_VENCIDA_1.titulo_id).map((p) =>
  p.titulo_id === PARCELA_VENCIDA_2.titulo_id ? { ...p, pago: 181.24, multa: 0, juros: 0, total_hoje: 18.76 } : p,
)

const f = (n: number) => `00000000-0000-4000-8000-0000000004${String(n).padStart(2, '0')}`
export const FORMAS_EXEMPLO: Retorno<'formas_pagamento_caixa'> = [
  { id: f(1), tipo: 'dinheiro', nome: 'Dinheiro', conta_nome: 'Caixa da loja', conta_tipo: 'caixa', aceita_troco: true, permite_parcelar: false, max_parcelas: 1, saldo_cliente: null as unknown as number, ordem: 1 },
  { id: f(2), tipo: 'pix', nome: 'PIX', conta_nome: 'Conta PIX', conta_tipo: 'pix', aceita_troco: false, permite_parcelar: false, max_parcelas: 1, saldo_cliente: null as unknown as number, ordem: 2 },
  { id: f(3), tipo: 'debito', nome: 'Débito', conta_nome: 'Banco', conta_tipo: 'banco', aceita_troco: false, permite_parcelar: false, max_parcelas: 1, saldo_cliente: null as unknown as number, ordem: 3 },
  { id: f(4), tipo: 'credito', nome: 'Crédito', conta_nome: 'Banco', conta_tipo: 'banco', aceita_troco: false, permite_parcelar: true, max_parcelas: 12, saldo_cliente: null as unknown as number, ordem: 4 },
  // fora da baixa: a tela esconde
  { id: f(5), tipo: 'prazo', nome: 'PRAZO', conta_nome: '', conta_tipo: '', aceita_troco: false, permite_parcelar: false, max_parcelas: 1, saldo_cliente: null as unknown as number, ordem: 90 },
  { id: f(6), tipo: 'credito_cliente', nome: 'Crédito do cliente', conta_nome: '', conta_tipo: '', aceita_troco: false, permite_parcelar: false, max_parcelas: 1, saldo_cliente: 50 as unknown as number, ordem: 91 },
]
export const FORMA_DINHEIRO = FORMAS_EXEMPLO[0].id
export const FORMA_PIX = FORMAS_EXEMPLO[1].id

const r2 = (n: number) => Math.round(n * 100) / 100

interface CorpoSimular {
  p_titulo_ids?: string[]
  p_valor_pago?: number | null
  p_desconto?: number
  p_dispensar?: boolean
}

function alocar(ids: string[], valor: number, descontoTotal: number, dispensar: boolean, base: Parcela[]): SimulacaoBaixa {
  const abertas = base.filter((p) => ids.includes(p.titulo_id)).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.parcela - b.parcela)
  let resto = valor
  let descResto = descontoTotal
  const linhas = abertas.map((p) => {
    const principal = r2(p.valor - p.pago)
    return {
      titulo_id: p.titulo_id, parcela: p.parcela, total_parcelas: p.total_parcelas, vencimento: p.vencimento, venda_id: p.venda_id,
      dias_atraso: p.dias_atraso, principal,
      multa: dispensar ? 0 : p.multa, juros: dispensar ? 0 : p.juros,
      multa_dispensada: dispensar ? p.multa : 0, juros_dispensado: dispensar ? p.juros : 0,
      multa_paga: 0, juros_pago: 0, principal_pago: 0, desconto: 0, principal_depois: principal, quitada: false, resta: 0,
    }
  })
  for (const l of linhas) {
    const pm = Math.min(resto, l.multa)
    resto = r2(resto - pm)
    const pj = Math.min(resto, l.juros)
    resto = r2(resto - pj)
    l.multa_paga = pm
    l.juros_pago = pj
  }
  for (const l of linhas) {
    const pp = Math.min(resto, l.principal)
    resto = r2(resto - pp)
    const pd = Math.min(descResto, r2(l.principal - pp))
    descResto = r2(descResto - pd)
    l.principal_pago = pp
    l.desconto = pd
    l.principal_depois = r2(l.principal - pp - pd)
    l.quitada = l.principal_depois === 0
    l.resta = r2(l.principal_depois + l.multa - l.multa_paga + l.juros - l.juros_pago)
  }
  const totP = r2(linhas.reduce((s, l) => s + l.principal, 0))
  const totM = r2(linhas.reduce((s, l) => s + l.multa, 0))
  const totJ = r2(linhas.reduce((s, l) => s + l.juros, 0))
  const totalDevido = r2(totP + totM + totJ - descontoTotal)
  return {
    parcelas: linhas, valor_parcelas: totP, multa: totM, juros: totJ, desconto: descontoTotal, total_devido: totalDevido,
    valor_pago: valor, sobra: resto, desconto_sobra: descResto, fica_em_aberto: Math.max(r2(totalDevido - valor), 0),
  }
}

/** Resposta de simular_baixa para { p_titulo_ids, p_valor_pago?, p_desconto?, p_dispensar? }. `base`: as parcelas em aberto do servidor. */
export function simularExemplo(corpo: unknown, base: Parcela[] = PARCELAS_ABERTAS): SimulacaoBaixa {
  const { p_titulo_ids: ids = [], p_valor_pago: pago = null, p_desconto: desconto = 0, p_dispensar: dispensar = false } = (corpo ?? {}) as CorpoSimular
  if (pago == null) {
    const devido = alocar(ids, 0, desconto, dispensar, base)
    return alocar(ids, devido.total_devido, desconto, dispensar, base)
  }
  return alocar(ids, pago, desconto, dispensar, base)
}

export const NUMERO_RECIBO_EXEMPLO = 144
export const RECIBO_ID_EXEMPLO = '00000000-0000-4000-8000-000000000501'
