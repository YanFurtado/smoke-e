// Regras de apresentação da H14. Multa, juros, total hoje e o total das parcelas marcadas vêm do banco
// (parcelas_cliente, extrato_cliente, simular_baixa). Aqui só se escolhe rótulo, tom e formato.
import type { ExtratoCliente, FichaPrazo, Retorno } from '@/lib/rpc'
import type { TomSituacao } from '@/ui'

export type Parcela = Retorno<'parcelas_cliente'>[number]
export type ReciboLinha = Retorno<'recibos_cliente'>[number]
export type Compra = ExtratoCliente['compras'][number]

/** Caminho da lista de contas a receber (H13). */
export const CAMINHO_H13 = '/host/financeiro/receber'

export type FiltroParcelas = 'aberto' | 'vencidas' | 'quitadas' | 'todas'
export const FILTROS_PARCELAS: { id: FiltroParcelas; rotulo: string }[] = [
  { id: 'aberto', rotulo: 'Em aberto' },
  { id: 'vencidas', rotulo: 'Vencidas' },
  { id: 'quitadas', rotulo: 'Quitadas' },
  { id: 'todas', rotulo: 'Todas' },
]

export type AbaFicha = 'parcelas' | 'compras' | 'recibos'

/** numeric pode vir como texto do PostgREST. */
export const num = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v))

export function lerParcela(p: Parcela): Parcela {
  return { ...p, valor: num(p.valor), pago: num(p.pago), multa: num(p.multa), juros: num(p.juros), total_hoje: num(p.total_hoje), dias_atraso: num(p.dias_atraso) }
}

/**
 * Cabeçalho da ficha como o servidor calculou (ficha_prazo): limite, em aberto e vencido de todas as lojas, bloqueios e
 * disponível (limite − em aberto, 0 se bloqueado). A tela só lê e formata.
 */
export interface ResumoPrazo {
  limite: number
  em_aberto: number
  vencido: number
  /** Bloqueado para venda a prazo (é o que a janela Limite e bloqueio liga e desliga). */
  bloqueadoPrazo: boolean
  /** "Vendas bloqueadas, fale com o gerente": a venda recusa qualquer forma. */
  bloqueadoVendas: boolean
  disponivel: number
}

/** numeric pode vir como texto do PostgREST. */
export function lerFichaPrazo(f: FichaPrazo): ResumoPrazo {
  return {
    limite: num(f.limite),
    em_aberto: num(f.em_aberto),
    vencido: num(f.vencido),
    bloqueadoPrazo: !!f.bloqueado_prazo,
    bloqueadoVendas: !!f.bloqueado_vendas,
    disponivel: num(f.disponivel),
  }
}

/** Só parcela em aberto de compra não cancelada entra na baixa. */
export const podeMarcar = (p: Parcela) => p.situacao === 'aberto' && !p.venda_cancelada

export interface LojasDasParcelas {
  /** Parcelas em aberto de outra loja que não a da sessão: a baixa não pega (dar_baixa é de uma loja só). */
  deOutraLoja: ReadonlySet<string>
  /** As outras lojas (ids) onde há parcelas em aberto. */
  outrasLojas: string[]
}

export function lojasDasParcelas(parcelas: Parcela[], lojaId: string | null | undefined): LojasDasParcelas {
  const deOutraLoja = new Set<string>()
  const outras = new Set<string>()
  for (const p of parcelas) {
    if (p.situacao !== 'aberto' || !lojaId || !p.loja_id || p.loja_id === lojaId) continue
    deOutraLoja.add(p.titulo_id)
    outras.add(p.loja_id)
  }
  return { deOutraLoja, outrasLojas: [...outras] }
}

export interface SituacaoTela {
  rotulo: string
  tom: TomSituacao
}

/** Situação de uma parcela: aberto com atraso = Vencida. */
export function situacaoParcela(situacao: string, diasAtraso: number, cancelada = false): SituacaoTela {
  if (cancelada || situacao === 'cancelado') return { rotulo: 'Cancelada', tom: 'apagado' }
  if (situacao === 'quitado') return { rotulo: 'Quitada', tom: 'positivo' }
  if (diasAtraso > 0) return { rotulo: 'Vencida', tom: 'erro' }
  return { rotulo: 'Em aberto', tom: 'apagado' }
}

export function situacaoRecibo(r: ReciboLinha): SituacaoTela {
  if (r.desfeito) return { rotulo: 'Baixa desfeita', tom: 'erro' }
  if (r.substitui_numero) return { rotulo: `Substitui o ${numeroRecibo(r.substitui_numero)}`, tom: 'positivo' }
  return { rotulo: 'Válido', tom: 'positivo' }
}

export const numeroRecibo = (n: number | null | undefined) => (n == null ? '' : String(n).padStart(4, '0'))
export const numeroVenda = (n: number | null | undefined) => (n == null ? '' : String(n).padStart(6, '0'))
export const tipoVenda = (t: string | null | undefined) => (t === 'nfce' ? 'NFC-e' : 'DAV')

/** "1 dia", "37 dias". */
export const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`

function partes(iso: string | null | undefined): { ano: string; mes: string; dia: string; hora: string; minuto: string } | null {
  if (!iso) return null
  // Só data ('AAAA-MM-DD'): já é a data da loja.
  const so = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (so) return { ano: so[1], mes: so[2], dia: so[3], hora: '', minuto: '' }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return { ano: v('year'), mes: v('month'), dia: v('day'), hora: v('hour'), minuto: v('minute') }
}

/** Data (ou instante) → 'DD/MM/AAAA' no fuso da loja. */
export function data(iso: string | null | undefined): string {
  const p = partes(iso)
  return p ? `${p.dia}/${p.mes}/${p.ano}` : '—'
}

/** → 'DD/MM'. */
export function diaMes(iso: string | null | undefined): string {
  const p = partes(iso)
  return p ? `${p.dia}/${p.mes}` : '—'
}

/** Instante → 'DD/MM/AAAA HH:MM' no fuso da loja. */
export function dataHora(iso: string | null | undefined): string {
  const p = partes(iso)
  return p ? `${p.dia}/${p.mes}/${p.ano}${p.hora ? ` ${p.hora}:${p.minuto}` : ''}` : '—'
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

/** Compras agrupadas por mês da compra (fuso da loja), da mais nova para a mais antiga. */
export function comprasPorMes(compras: Compra[]): { mes: string; compras: Compra[] }[] {
  const ordenadas = [...compras].sort((a, b) => String(b.data).localeCompare(String(a.data)))
  const grupos: { chave: string; mes: string; compras: Compra[] }[] = []
  for (const c of ordenadas) {
    const p = partes(c.data)
    const chave = p ? `${p.ano}-${p.mes}` : '?'
    const mes = p ? `${MESES[Number(p.mes) - 1]} de ${p.ano}` : 'Sem data'
    const g = grupos.find((x) => x.chave === chave)
    if (g) g.compras.push(c)
    else grupos.push({ chave, mes, compras: [c] })
  }
  return grupos.map(({ mes, compras: lista }) => ({ mes, compras: lista }))
}

/** CPF 987.654.321-00 / CNPJ 11.222.333/0001-81. */
export function documentoFormatado(doc: string | null | undefined): string | null {
  const d = (doc ?? '').replace(/\D/g, '')
  if (d.length === 11) return `CPF ${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `CNPJ ${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return doc ? doc : null
}

/** (87) 99102-7754. */
export function telefoneFormatado(tel: string | null | undefined): string | null {
  const d = (tel ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return tel ? tel : null
}

/** Número para o link do WhatsApp (com 55). null se não der para ligar. */
export function telefoneWhatsapp(tel: string | null | undefined): string | null {
  const d = (tel ?? '').replace(/\D/g, '')
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d
  return null
}

/**
 * Limite digitado: "1.200,50", "1200,5", "1200.50", "800.5", "1.200", "1200". null = vazio ou inválido.
 * Mesma regra do fundo de troco (caixa/movimentos/D01/formato.ts): com vírgula, o ponto é milhar; sem vírgula,
 * ponto seguido de exatamente 3 dígitos em cada grupo é milhar ("1.200" = 1200) e o resto é decimal ("1200.50").
 */
// promover: igual ao lerValor do D01; o dono das pastas comuns pode juntar os dois em um só.
export function lerValor(texto: string): number | null {
  const limpo = texto.trim().replace(/\s|R\$/g, '')
  if (!limpo) return null
  let normal: string
  if (limpo.includes(',')) normal = limpo.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, '')
  else normal = limpo
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(normal)) return null
  return Math.round(Number(normal) * 100) / 100
}

/**
 * Mensagem de cobrança (editável antes de abrir o WhatsApp): parcelas vencidas com o valor de hoje que o banco
 * calculou (total_hoje, com multa e juros), ou o lembrete do próximo vencimento.
 */
export function mensagemCobranca(extrato: ExtratoCliente, loja: string, reais: (n: number) => string): string {
  const nome = (extrato.cliente?.nome ?? '').split(' ')[0] || 'tudo bem'
  const abertas = extrato.compras
    .filter((c) => !c.cancelada)
    .flatMap((c) => (c.parcelas ?? []).filter((p) => p.situacao === 'aberto').map((p) => ({ c, p })))
    .sort((a, b) => String(a.p.vencimento).localeCompare(String(b.p.vencimento)))
  const vencidas = abertas.filter((x) => num(x.p.dias_atraso) > 0)
  const ola = `Olá, ${nome}. Aqui é da ${loja}.`
  if (vencidas.length > 0) {
    const linhas = vencidas.map(
      ({ c, p }) => `- Parcela ${p.parcela} de ${p.total_parcelas} do ${tipoVenda(c.tipo)} ${numeroVenda(c.numero)}, venceu em ${data(p.vencimento)}: ${reais(num(p.total_hoje))} hoje`,
    )
    const total = vencidas.reduce((s, x) => s + num(x.p.total_hoje), 0)
    const uma = vencidas.length === 1
    return [
      ola,
      uma ? 'Consta uma parcela vencida no seu crediário:' : 'Constam parcelas vencidas no seu crediário:',
      ...linhas,
      ...(uma ? [] : [`Total hoje, com multa e juros: ${reais(total)}`]),
      'Podemos combinar o pagamento?',
    ].join('\n')
  }
  const proxima = abertas[0]
  if (proxima) {
    const { c, p } = proxima
    return `${ola}\nLembrete: a parcela ${p.parcela} de ${p.total_parcelas} do ${tipoVenda(c.tipo)} ${numeroVenda(c.numero)} vence em ${data(p.vencimento)}, no valor de ${reais(num(p.total_hoje))}.`
  }
  return `${ola}\nO seu crediário está em dia, sem parcelas em aberto.`
}
