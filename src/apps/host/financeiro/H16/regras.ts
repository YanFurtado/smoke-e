// Regras de apresentação da H16 · Recibo. Os valores do recibo (multa, juros, desconto, falta da compra, saldo devedor)
// são o retrato do dia gravado pelo banco em dar_baixa; aqui só se escolhe rótulo, agrupa por compra e formata.
import type { Recibo } from '@/lib/rpc'
import { telefoneWhatsapp } from '../H14/regras'

export const caminhoRecibo = (clienteId: string, reciboId: string, opcoes: { desfazer?: boolean } = {}) =>
  `/host/financeiro/receber/${clienteId}/recibo/${reciboId}${opcoes.desfazer ? '?desfazer=1' : ''}`

/** Volta para a aba Pagamentos e recibos da ficha. */
export const caminhoRecibos = (clienteId: string) => `/host/financeiro/receber/${clienteId}?aba=recibos`

export const centavos = (n: number) => Math.round(n * 100) / 100

/** numeric pode vir como texto do PostgREST. */
const num = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v))

type ParcelaRecibo = Recibo['parcelas'][number]

export interface CompraDoRecibo {
  vendaId: string
  tipo: string
  numero: number
  data: string
  total: number
  produtos: { descricao: string; quantidade: number; total: number }[]
  /** O que falta da compra depois desta baixa (0 = compra quitada). Vale o da última parcela da compra no recibo. */
  falta: number
  parcelas: ParcelaRecibo[]
}

/** As compras do recibo, na ordem em que aparecem, com as parcelas pagas de cada uma (uma compra pode ter duas). */
export function comprasDoRecibo(r: Recibo): CompraDoRecibo[] {
  const compras: CompraDoRecibo[] = []
  for (const p of r.parcelas ?? []) {
    let c = compras.find((x) => x.vendaId === p.compra.venda_id)
    if (!c) {
      c = {
        vendaId: p.compra.venda_id,
        tipo: p.compra.tipo,
        numero: p.compra.numero,
        data: p.compra.data,
        total: num(p.compra.total),
        produtos: (p.compra.produtos ?? []).map((x) => ({ descricao: x.descricao, quantidade: num(x.quantidade), total: num(x.total) })),
        falta: 0,
        parcelas: [],
      }
      compras.push(c)
    }
    c.parcelas.push(p)
    c.falta = num(p.falta_da_compra)
  }
  return compras
}

/** Multa e juros pagos na baixa, e os dispensados (soma das parcelas do recibo). */
export function encargosDoRecibo(r: Recibo): { pagos: number; dispensados: number } {
  const ps = r.parcelas ?? []
  return {
    pagos: centavos(ps.reduce((s, p) => s + num(p.multa) + num(p.juros), 0)),
    dispensados: centavos(ps.reduce((s, p) => s + num(p.multa_dispensada) + num(p.juros_dispensado), 0)),
  }
}

/** desfeito_em vem no conteúdo do recibo quando a baixa é desfeita (o tipo do contrato não lista). */
export const desfeitoEm = (r: Recibo): string | null => (r as Recibo & { desfeito_em?: string }).desfeito_em ?? null

/** Link do WhatsApp com o texto pronto. Sem telefone com DDD, abre o WhatsApp para escolher o contato. */
export function linkWhatsapp(telefone: string | null | undefined, texto: string): string {
  const tel = telefoneWhatsapp(telefone)
  return `https://wa.me/${tel ?? ''}?text=${encodeURIComponent(texto)}`
}

/** Texto curto do recibo para o WhatsApp do cliente (o recibo inteiro está na impressão). */
export function mensagemRecibo(r: Recibo, loja: string, reais: (n: number) => string, hora: (iso: string) => string): string {
  const primeiro = (r.cliente?.nome ?? '').split(' ')[0] || 'tudo bem'
  const linhas = [`Olá, ${primeiro}. Recibo Nº ${String(r.numero).padStart(4, '0')} da ${loja}, de ${hora(r.data)}.`]
  linhas.push(`Recebemos ${reais(num(r.valor_pago))}${r.formas?.length ? ` (${r.formas.map((f) => `${f.forma} ${reais(num(f.valor))}`).join(' + ')})` : ''}.`)
  for (const c of comprasDoRecibo(r)) {
    const tipo = c.tipo === 'nfce' ? 'NFC-e' : 'DAV'
    for (const p of c.parcelas) linhas.push(`- Parcela ${p.parcela} de ${p.total_parcelas} do ${tipo} ${String(c.numero).padStart(6, '0')}: ${reais(num(p.principal))}`)
    linhas.push(c.falta > 0 ? `  Falta desta compra: ${reais(c.falta)}` : '  Compra quitada')
  }
  const { pagos, dispensados } = encargosDoRecibo(r)
  if (pagos > 0) linhas.push(`Multa e juros pagos: ${reais(pagos)}`)
  if (dispensados > 0) linhas.push(`Multa e juros dispensados: ${reais(dispensados)}`)
  if (num(r.desconto) > 0) linhas.push(`Desconto: ${reais(num(r.desconto))}`)
  linhas.push(`Saldo devedor total: ${reais(num(r.saldo_devedor))}`)
  if (r.desfeito) linhas.push('Atenção: esta baixa foi desfeita.')
  return linhas.join('\n')
}
