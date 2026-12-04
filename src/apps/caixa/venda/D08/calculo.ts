// D08 · Venda a prazo. Contas da tela, em centavos inteiros, e datas como 'AAAA-MM-DD' (dia civil, sem fuso).
// "Hoje" vem do servidor (hoje()), nunca do relógio deste computador. Aqui só se mostra e se recusa cedo: quem decide
// limite, bloqueio, parcela vencida, parcelas e vencimento é finalizar_venda, numa transação (e a tela repete o que ele diz).
import { reais } from '@/ui'

/** Primeiro vencimento: depois de hoje, até hoje + 120 dias (a mesma janela de finalizar_venda). */
export const DIAS_MAXIMOS_DO_PRIMEIRO_VENCIMENTO = 120

const centavosDe = (n: number) => Math.round(Number(n) * 100)

// ── Datas ────────────────────────────────────────────────────────────────────────────────────────────────────

function partes(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(Date.UTC(a, mes - 1, d))
  return t.getUTCFullYear() === a && t.getUTCMonth() === mes - 1 && t.getUTCDate() === d ? [a, mes, d] : null
}

const montar = (a: number, mes: number, d: number) => `${String(a).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** '2026-12-24' + 30 dias → '2027-01-23'. */
export function somarDias(iso: string, dias: number): string {
  const p = partes(iso)
  if (!p) throw new Error(`Data inválida: ${iso}`)
  const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + dias))
  return montar(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/**
 * Como `date + make_interval(months => n)` do Postgres: o mesmo dia no mês de destino, ou o último dia dele quando não existe
 * (31/01 + 1 mês = 28/02). Sempre contado da data base (31/01 + 2 meses = 31/03), não de parcela em parcela.
 */
export function somarMeses(iso: string, meses: number): string {
  const p = partes(iso)
  if (!p) throw new Error(`Data inválida: ${iso}`)
  const destino = p[0] * 12 + (p[1] - 1) + meses
  const a = Math.floor(destino / 12)
  const mes = (destino % 12) + 1
  const ultimo = new Date(Date.UTC(a, mes, 0)).getUTCDate()
  return montar(a, mes, Math.min(p[2], ultimo))
}

/** '2026-12-24' → '24/12/2026'. */
export function mostrarData(iso: string): string {
  const p = partes(iso)
  return p ? `${String(p[2]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}/${p[0]}` : iso
}

/** O que se digita no campo: só dígitos, com as barras entrando sozinhas ("24122026" → "24/12/2026"). */
export function mascaraData(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

/** '24/12/2026' → '2026-12-24'; texto incompleto ou dia que não existe (31/02) → null. */
export function lerData(texto: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim())
  if (!m) return null
  const iso = montar(Number(m[3]), Number(m[2]), Number(m[1]))
  return partes(iso) ? iso : null
}

/** 1º vencimento sugerido: hoje + vencimento padrão da loja (Configurações › Regras do caixa). */
export const vencimentoSugerido = (hoje: string, diasPadrao: number) => somarDias(hoje, diasPadrao)

/** Último dia que o 1º vencimento pode ter: hoje + 120 dias. */
export const ultimoVencimento = (hoje: string) => somarDias(hoje, DIAS_MAXIMOS_DO_PRIMEIRO_VENCIMENTO)

/** Por que a data do 1º vencimento não serve (ou null). `iso` é o que `lerData` devolveu. */
export function recusaDoVencimento(iso: string | null, hoje: string): string | null {
  if (!iso) return 'Informe o 1º vencimento (dd/mm/aaaa)'
  if (iso <= hoje) return 'O primeiro vencimento precisa ser depois de hoje'
  const ultimo = ultimoVencimento(hoje)
  if (iso > ultimo) return `O primeiro vencimento pode ser até ${mostrarData(ultimo)} (${DIAS_MAXIMOS_DO_PRIMEIRO_VENCIMENTO} dias)`
  return null
}

// ── Parcelas ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ParcelaPrazo {
  numero: number
  total: number
  /** 'AAAA-MM-DD' */
  vencimento: string
  /** Em reais, com duas casas. */
  valor: number
}

/**
 * As parcelas como finalizar_venda grava os títulos: cada uma é o valor ÷ parcelas arredondado ao centavo e a última leva
 * o resto (R$ 100,00 em 3x: 33,33 + 33,33 + 33,34). Vencimentos mensais contados do primeiro.
 */
export function parcelasDoPrazo(valor: number, parcelas: number, primeiroVencimento: string): ParcelaPrazo[] {
  const total = centavosDe(valor)
  const cada = Math.round(total / parcelas)
  return Array.from({ length: parcelas }, (_, i) => ({
    numero: i + 1,
    total: parcelas,
    vencimento: somarMeses(primeiroVencimento, i),
    valor: (i < parcelas - 1 ? cada : total - cada * (parcelas - 1)) / 100,
  }))
}

/** Valor tão pequeno que alguma parcela ficaria sem centavo (o título não aceita valor zero). */
export function pequenoDemais(valor: number, parcelas: number): boolean {
  const total = centavosDe(valor)
  const cada = Math.round(total / parcelas)
  return cada < 1 || total - cada * (parcelas - 1) < 1
}

/** "Único", "2x", "3x". */
export const rotuloDasParcelas = (n: number) => (n === 1 ? 'Único' : `${n}x`)

// ── Cliente a prazo ──────────────────────────────────────────────────────────────────────────────────────────

/** O que o banco diz do cliente a prazo (ficha_cliente.prazo e .bloqueado). A tela mostra e não refaz a conta. */
export interface PrazoDoCliente {
  limite: number
  emAberto: number
  /** limite − em aberto (0 quando negativo), calculado pelo banco. */
  disponivel: number
  bloqueadoPrazo: boolean
  /** "Bloquear vendas" do cadastro: bloqueia qualquer venda, inclusive a prazo. */
  clienteBloqueado: boolean
  /** Há parcela em aberto vencida: vender a prazo pede a senha do supervisor nesta venda. */
  vencido: boolean
}

/**
 * Por que este cliente não compra este valor a prazo (ou null). Mesma ordem e mesmo texto de finalizar_venda; o banco confere
 * de novo ao finalizar. Cliente com parcela vencida não é recusa: pede a senha do supervisor (ver usePrazo).
 */
export function recusaDoCliente(c: PrazoDoCliente, valor: number | null): string | null {
  if (c.clienteBloqueado) return 'Vendas bloqueadas, fale com o gerente'
  if (c.bloqueadoPrazo) return 'Cliente bloqueado para venda a prazo'
  if (centavosDe(c.limite) <= 0) return 'Cliente sem limite para venda a prazo'
  if (valor != null && centavosDe(valor) > centavosDe(c.disponivel)) {
    return `Acima do disponível: pode comprar a prazo até ${reais(c.disponivel)}`
  }
  return null
}
