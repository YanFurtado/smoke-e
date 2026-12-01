// Formatos do histórico completo (D15). Nenhum valor ou prazo é calculado aqui: tudo vem de
// historico_cliente e ficha_cliente. Aqui só se escolhe como escrever cada dado.
import type { FichaCliente, HistoricoCliente } from '@/lib/rpc'
import { numero } from '@/ui'

export type PeriodoHistorico = '30d' | '90d' | '12m' | 'tudo'

export const PERIODOS: { id: PeriodoHistorico; rotulo: string }[] = [
  { id: '30d', rotulo: '30 dias' },
  { id: '90d', rotulo: '90 dias' },
  { id: '12m', rotulo: '12 meses' },
  { id: 'tudo', rotulo: 'Tudo' },
]

export type Compra = HistoricoCliente['meses'][number]['compras'][number]

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

/** '2026-11' → 'Novembro de 2026'. */
export function nomeDoMes(mes: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(mes)
  if (!m) return mes
  return `${MESES[Number(m[2]) - 1] ?? m[2]} de ${m[1]}`
}

/** '2026-11' → 'N' (inicial do mês, rótulo das barras). */
export function inicialDoMes(mes: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(mes)
  return m ? (MESES[Number(m[2]) - 1]?.[0] ?? '') : ''
}

const FUSO = 'America/Recife'
const DATA = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' })
const DIA_MES_HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

/** Instante do servidor → '21/11/2026' no fuso da loja. */
export function dataDoServidor(dataHora: string | null | undefined): string {
  const d = dataHora ? new Date(dataHora) : null
  return d && !Number.isNaN(d.getTime()) ? DATA.format(d) : '—'
}

/** Instante do servidor → '21/11 17:12' no fuso da loja. */
export function diaMesHora(dataHora: string): string {
  const d = new Date(dataHora)
  if (Number.isNaN(d.getTime())) return ''
  return DIA_MES_HORA.format(d).replace(',', '')
}

/** '1997-12-03' → '03/12/1997' (data sem hora: não passa por fuso). */
export function dataISO(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

/**
 * Idade de hoje a partir do que o banco devolve (aniversario.completa = idade no próximo aniversário;
 * dias = 0 é hoje). Sem consultar o relógio do aparelho.
 */
export function idadeDoCliente(aniversario: FichaCliente['aniversario']): number | null {
  if (!aniversario) return null
  return aniversario.dias === 0 ? aniversario.completa : aniversario.completa - 1
}

/** Nascimento e idade: '27/11/1997 · 28 anos'. */
export function nascimentoEIdade(ficha: Pick<FichaCliente, 'nascimento' | 'aniversario'>): string {
  if (!ficha.nascimento) return '—'
  const idade = idadeDoCliente(ficha.aniversario)
  const data = dataISO(ficha.nascimento)
  return idade == null ? data : `${data} · ${idade} ${idade === 1 ? 'ano' : 'anos'}`
}

/** '12345678909' → '123.456.789-09'; 14 dígitos → '12.345.678/0001-95'. */
export function documentoFormatado(documento: string | null | undefined): string {
  const d = (documento ?? '').replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return d || '—'
}

export function cidadeUF(ficha: Pick<FichaCliente, 'cidade' | 'uf'>): string {
  if (ficha.cidade && ficha.uf) return `${ficha.cidade}–${ficha.uf}`
  return ficha.cidade || ficha.uf || '—'
}

/** Quantidade do item: inteira sem casas, fracionada com até 3. */
export function quantidade(q: number): string {
  return Number.isInteger(q) ? String(q) : numero(q, 3).replace(/0+$/, '').replace(/,$/, '')
}

/** "7 itens" (soma das quantidades da compra). */
export function textoItens(compra: Pick<Compra, 'itens'>): string {
  const total = compra.itens.reduce((s, i) => s + Number(i.quantidade), 0)
  const n = Number.isInteger(total) ? total : Math.round(total * 1000) / 1000
  return `${quantidade(n)} ${n === 1 ? 'item' : 'itens'}`
}

/** "Pix + Dinheiro + Crédito" → "Pix + 2" (a forma principal e quantas mais entraram). */
export function pagamentoResumido(pagamento: string | null): string {
  if (!pagamento) return '—'
  const formas = pagamento.split(' + ')
  return formas.length > 1 ? `${formas[0]} + ${formas.length - 1}` : pagamento
}

/** Número do DAV/NFC-e com 6 dígitos: 1431 → '001431'. */
export function numeroDaVenda(n: number): string {
  return String(n).padStart(6, '0')
}

/** Código do produto com 6 dígitos: 6264 → '006264'. */
export function codigoDoProduto(n: number): string {
  return String(n).padStart(6, '0')
}

/**
 * O que vai para p_busca. Número do DAV digitado com zeros à esquerda ('001431') vira '1431', porque o banco
 * compara com o número da venda sem zeros; nome de produto segue como foi digitado.
 */
export function buscaParaOBanco(texto: string): string | undefined {
  const t = texto.trim()
  if (!t) return undefined
  return /^\d+$/.test(t) ? String(Number(t)) : t
}

/** Percentual de cada forma de pagamento sobre o total pago (só para desenhar a barra). */
export function porcentagens(formas: HistoricoCliente['como_paga']): { forma: string; valor: number; pct: number }[] {
  const total = formas.reduce((s, f) => s + Number(f.valor), 0)
  return formas.map((f) => ({ forma: f.forma, valor: Number(f.valor), pct: total > 0 ? Math.round((Number(f.valor) / total) * 100) : 0 }))
}
