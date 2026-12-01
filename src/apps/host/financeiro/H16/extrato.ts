// Extrato do cliente a prazo (FI-03): cada compra com data, DAV, produtos e valores, as parcelas com vencimento e situação
// (vencida com multa e juros) e o total em aberto hoje. Sai em A4 pelo motor de relatórios (o mesmo da H24: impressão e
// PDF) e em texto para o WhatsApp. Valores e datas vêm de extrato_cliente (servidor); aqui só se formata.
import { criarMedidor, gerarPdf, montarModelo, paginar, type ContextoEmissao, type DadosRelatorio, type DefinicaoRelatorio, type Linha, type ModeloRelatorio, type Pagina } from '../../relatorios/_motor'
import type { ExtratoCliente } from '@/lib/rpc'
import { data, dias, numeroVenda, tipoVenda } from '../H14/regras'

type Compra = ExtratoCliente['compras'][number]
type Parcela = Compra['parcelas'][number]

const num = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v))

/** "AAAA-MM-DD" da data da loja (Recife) a partir de um instante do servidor. */
export function hojeIso(agora: string): string {
  const d = new Date(agora)
  if (Number.isNaN(d.getTime())) return agora.slice(0, 10)
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

const cancelada = (c: Compra, p: Parcela) => c.cancelada || p.situacao === 'cancelado'

/** Situação de uma parcela no extrato: Paga, A vencer, Vencida há N dias ou Cancelada. */
export function situacaoNoExtrato(c: Compra, p: Parcela): string {
  if (cancelada(c, p)) return 'Cancelada'
  if (p.situacao === 'quitado') return 'Paga'
  const atraso = num(p.dias_atraso)
  return atraso > 0 ? `Vencida há ${dias(atraso)}` : 'A vencer'
}

/** "DAV 004517 · 03/08/2026 · R$ 330,00" (e "· COMPRA CANCELADA"). */
export function tituloDaCompra(c: Compra, reais: (n: number) => string): string {
  return `${tipoVenda(c.tipo)} ${numeroVenda(c.numero)} · ${data(c.data)} · ${reais(num(c.total))}${c.cancelada ? ' · COMPRA CANCELADA' : ''}`
}

export function definicaoExtrato(nomeCliente: string): DefinicaoRelatorio {
  return {
    id: 'extrato-prazo',
    titulo: `Extrato a prazo · ${nomeCliente}`,
    categoria: 'Financeiro',
    // posição de hoje, sem período nem operador: o cabeçalho da folha diz "Situação atual"
    filtros: { periodo: false, operador: false },
    secoes: [
      {
        id: 'parcelas',
        titulo: 'Compras a prazo e parcelas',
        agrupar: { chave: 'compra', rotulo: 'Compra' },
        colunas: [
          { chave: 'parcela', rotulo: 'Parcela', tipo: 'texto', peso: 0.8 },
          { chave: 'vencimento', rotulo: 'Vencimento', tipo: 'data', peso: 1 },
          { chave: 'situacao', rotulo: 'Situação', tipo: 'texto', peso: 1.6 },
          { chave: 'valor', rotulo: 'Valor', tipo: 'dinheiro', peso: 1 },
          { chave: 'em_aberto', rotulo: 'Em aberto', tipo: 'dinheiro', peso: 1 },
          { chave: 'multa', rotulo: 'Multa', tipo: 'dinheiro', peso: 0.8 },
          { chave: 'juros', rotulo: 'Juros', tipo: 'dinheiro', peso: 0.8 },
          { chave: 'total_hoje', rotulo: 'Total hoje', tipo: 'dinheiro', peso: 1.1 },
        ],
        resumo: [
          { rotulo: 'Parcelas vencidas', valores: [{ calculo: { tipo: 'contagem', onde: { chave: 'vencida', igual: true } }, tipo: 'inteiro' }] },
        ],
        vazio: 'Nenhuma compra a prazo',
        total: { rotulo: 'Total' },
      },
      {
        id: 'produtos',
        titulo: 'Produtos das compras',
        agrupar: { chave: 'compra', rotulo: 'Compra' },
        colunas: [
          { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
          { chave: 'quantidade', rotulo: 'Quantidade', tipo: 'quantidade', casas: 2, peso: 1, total: 'nenhum' },
          { chave: 'preco', rotulo: 'Preço unitário', tipo: 'dinheiro', peso: 1.2, total: 'nenhum' },
          { chave: 'total', rotulo: 'Total', tipo: 'dinheiro', peso: 1.2 },
        ],
        ocultarSeVazia: true,
        total: false,
      },
    ],
  }
}

/** As linhas das duas seções. Compras da mais antiga para a mais nova; o total em aberto hoje é o do servidor. */
export function dadosDoExtrato(e: ExtratoCliente, reais: (n: number) => string): DadosRelatorio {
  const compras = [...(e.compras ?? [])].sort((a, b) => String(a.data).localeCompare(String(b.data)))
  const parcelas: Linha[] = []
  const produtos: Linha[] = []
  for (const c of compras) {
    const compra = tituloDaCompra(c, reais)
    for (const p of c.parcelas ?? []) {
      const anulada = cancelada(c, p)
      const aberta = !anulada && p.situacao === 'aberto'
      parcelas.push({
        compra,
        parcela: `${p.parcela} de ${p.total_parcelas}`,
        vencimento: p.vencimento,
        situacao: situacaoNoExtrato(c, p),
        // parcela cancelada não conta nos totais: sem valor
        valor: anulada ? null : num(p.valor),
        em_aberto: aberta ? num(p.principal_aberto) : 0,
        multa: aberta ? num(p.multa) : 0,
        juros: aberta ? num(p.juros) : 0,
        total_hoje: aberta ? num(p.total_hoje) : 0,
        vencida: aberta && num(p.dias_atraso) > 0,
      })
    }
    for (const x of c.produtos ?? []) {
      produtos.push({ compra, produto: x.descricao, quantidade: num(x.quantidade), preco: num(x.preco_unitario), total: num(x.total) })
    }
  }
  return { parcelas, produtos }
}

/** O extrato como folhas A4 (null-safe: nome e contexto do chamador). */
export function modeloDoExtrato(e: ExtratoCliente, contexto: ContextoEmissao, reais: (n: number) => string): ModeloRelatorio {
  const nome = e.cliente?.nome ?? 'Cliente'
  const definicao = definicaoExtrato(nome)
  // "Em aberto hoje" sai do servidor (extrato_cliente.total_hoje), não da soma das linhas
  definicao.secoes[0].resumo = [
    { rotulo: 'Em aberto hoje, com multa e juros', valores: [{ calculo: () => num(e.total_hoje), tipo: 'dinheiro' }] },
    ...(definicao.secoes[0].resumo ?? []),
  ]
  const hoje = hojeIso(contexto.emitidoEm)
  return montarModelo(definicao, dadosDoExtrato(e, reais), { inicio: hoje, fim: hoje, operadorId: null }, contexto)
}

export function paginasDoExtrato(modelo: ModeloRelatorio): Pagina[] {
  return paginar(modelo, criarMedidor())
}

export function pdfDoExtrato(modelo: ModeloRelatorio, paginas: Pagina[]): Uint8Array {
  return gerarPdf(paginas, { titulo: modelo.definicao.titulo, autor: modelo.contexto.usuario, criadoEm: modelo.contexto.emitidoEm })
}

/** extrato-maria-silva_2026-11-24.pdf */
export function nomeDoPdf(nomeCliente: string, hoje: string): string {
  const slug = nomeCliente
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `extrato-${slug || 'cliente'}_${hoje}.pdf`
}

/** Texto do extrato para o WhatsApp do cliente: as compras com as parcelas em aberto e o total de hoje. */
export function mensagemExtrato(e: ExtratoCliente, loja: string, reais: (n: number) => string): string {
  const nome = (e.cliente?.nome ?? '').split(' ')[0] || 'tudo bem'
  const linhas = [`Olá, ${nome}. Aqui é da ${loja}. Segue o extrato do seu crediário:`]
  const compras = [...(e.compras ?? [])].filter((c) => !c.cancelada).sort((a, b) => String(a.data).localeCompare(String(b.data)))
  for (const c of compras) {
    const abertas = (c.parcelas ?? []).filter((p) => p.situacao === 'aberto')
    linhas.push(`${tipoVenda(c.tipo)} ${numeroVenda(c.numero)} (${data(c.data)}), ${reais(num(c.total))}${abertas.length === 0 ? ': quitada' : ':'}`)
    for (const p of abertas) {
      const atraso = num(p.dias_atraso)
      linhas.push(`- Parcela ${p.parcela} de ${p.total_parcelas}, vence em ${data(p.vencimento)}${atraso > 0 ? `, vencida há ${dias(atraso)}` : ''}: ${reais(num(p.total_hoje))} hoje`)
    }
  }
  linhas.push(`Total em aberto hoje, com multa e juros: ${reais(num(e.total_hoje))}`)
  return linhas.join('\n')
}
