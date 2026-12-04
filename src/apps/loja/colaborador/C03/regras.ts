/*
  Regras da C03 (pedidos). A ordem das situações e as mensagens são as do protótipo e as do banco
  (interno.mudar_situacao_pedido): novo → confirmado → separado → pronto (retirada) ou a_caminho (entrega) →
  concluído; cancelar vale até concluir. Quem decide é o servidor (colaborador_avancar_pedido); aqui só se
  escolhe qual botão mostrar e que texto levar no WhatsApp.
*/
import type { PedidoSite } from '@/lib/rpc'
import { reais } from '@/ui'
import { nomeDaLoja, siglaDaLoja } from '../_comum/lojas'
import { ROTULO_DA_SITUACAO, emAndamento, type SituacaoPedido } from '../_comum/Pilula'

export type FiltroDePedidos = 'ativos' | 'sem' | 'concluidos' | 'cancelados' | 'todos'

export const FILTROS: Array<{ id: FiltroDePedidos; rotulo: string }> = [
  { id: 'ativos', rotulo: 'Em andamento' },
  { id: 'sem', rotulo: 'Sem atendente' },
  { id: 'concluidos', rotulo: 'Concluídos' },
  { id: 'cancelados', rotulo: 'Cancelados' },
  { id: 'todos', rotulo: 'Todos' },
]

export function filtroValido(valor: string | null): FiltroDePedidos {
  return FILTROS.some((f) => f.id === valor) ? (valor as FiltroDePedidos) : 'ativos'
}

/** Botão do próximo passo, pelo nome da situação para onde o pedido vai. */
export const ACAO_DO_PASSO: Partial<Record<SituacaoPedido, string>> = {
  confirmado: 'Confirmar pedido',
  separado: 'Marcar como separado',
  pronto: 'Avisar que está pronto',
  a_caminho: 'Saiu para entrega',
  concluido: 'Concluir pedido',
}

type Passo = Pick<PedidoSite, 'situacao' | 'tipo_entrega'>

/** Para onde um pedido pode ir (nenhum volta para "novo"). */
export type SituacaoDeDestino = Exclude<SituacaoPedido, 'novo'>

export function proximaSituacao(p: Passo): SituacaoDeDestino | null {
  switch (p.situacao) {
    case 'novo':
      return 'confirmado'
    case 'confirmado':
      return 'separado'
    case 'separado':
      return p.tipo_entrega === 'entrega' ? 'a_caminho' : 'pronto'
    case 'pronto':
    case 'a_caminho':
      return 'concluido'
    default:
      return null
  }
}

export interface Etapa {
  chave: SituacaoPedido
  rotulo: string
}

/** As cinco etapas do pedido (a quarta depende de ser entrega ou retirada). */
export function etapasDoPedido(p: Pick<PedidoSite, 'tipo_entrega'>): Etapa[] {
  const quarta: SituacaoPedido = p.tipo_entrega === 'entrega' ? 'a_caminho' : 'pronto'
  return [
    { chave: 'novo', rotulo: 'Novo' },
    { chave: 'confirmado', rotulo: 'Confirmado' },
    { chave: 'separado', rotulo: 'Separado' },
    { chave: quarta, rotulo: quarta === 'a_caminho' ? 'Saiu' : 'Pronto' },
    { chave: 'concluido', rotulo: 'Concluído' },
  ]
}

/** Posição da situação nas etapas (0 a 4); -1 se cancelado. */
export const posicaoDaEtapa = (p: Passo): number => (p.situacao === 'cancelado' ? -1 : etapasDoPedido(p).findIndex((e) => e.chave === p.situacao))

export function rotuloDoPagamento(p: Pick<PedidoSite, 'forma_pagamento' | 'parcelas' | 'troco_para'>): string {
  switch (p.forma_pagamento) {
    case 'pix':
      return 'Pix'
    case 'credito':
      return p.parcelas > 1 ? `Cartão de crédito em ${p.parcelas}x sem juros` : 'Cartão de crédito'
    case 'debito':
      return 'Cartão de débito'
    case 'carteira':
      return 'Carteira digital'
    default:
      return p.troco_para ? `Dinheiro · troco para ${reais(p.troco_para)}` : 'Dinheiro'
  }
}

/** '87988124470' → '(87) 98812-4470'. Número fora do padrão volta como veio. */
export function telefoneLegivel(bruto: string): string {
  const d = bruto.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  const m = /^(\d{2})(\d{4,5})(\d{4})$/.exec(d)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : bruto
}

/** Link do WhatsApp do cliente com o texto pronto (celular brasileiro: 55 + DDD + número). */
export function linkDoWhatsApp(bruto: string, mensagem: string): string {
  const d = bruto.replace(/\D/g, '')
  const fone = /^55\d{10,11}$/.test(d) ? d : `55${d}`
  return `https://api.whatsapp.com/send?phone=${fone}&text=${encodeURIComponent(mensagem)}`
}

/** Mensagem para o cliente conforme a situação do pedido (a do protótipo, sem boleto). */
export function mensagemParaOCliente(p: PedidoSite, quemAtende: string): string {
  const primeiro = p.cliente_nome.trim().split(/\s+/)[0] || 'tudo bem'
  const sigla = siglaDaLoja(p.loja)
  const loja = sigla ? `Smoke House ${p.loja}` : 'Smoke House'
  const onde = sigla ? `${loja}, ${nomeDaLoja(sigla)}` : loja
  const porSituacao: Record<SituacaoPedido, string> = {
    novo: `recebemos seu pedido ${p.codigo}. Já vou conferir tudo por aqui.`,
    confirmado: `seu pedido ${p.codigo} está confirmado! Total de ${reais(p.total)}.${
      p.forma_pagamento === 'pix'
        ? ' Vou te mandar o QR code do Pix agora.'
        : p.forma_pagamento === 'credito' && p.tipo_entrega === 'entrega'
          ? ' Se preferir pagar antes, te mando o link do cartão.'
          : ''
    }`,
    separado: `seu pedido ${p.codigo} já está separado.`,
    pronto: `seu pedido ${p.codigo} está pronto para retirada na ${onde}. Traga um documento com foto.`,
    a_caminho: `seu pedido ${p.codigo} saiu para entrega! Tenha um documento com foto em mãos.`,
    concluido: 'obrigado pela compra! Qualquer coisa, é só chamar aqui.',
    cancelado: `seu pedido ${p.codigo} foi cancelado. Se precisar, estou à disposição.`,
  }
  return `Olá, ${primeiro}! Aqui é ${quemAtende}, da ${loja}. ${porSituacao[p.situacao] ?? ''}`.trim()
}

/** Quantidade de unidades do pedido (a soma das quantidades dos itens). */
export const quantidadeDeItens = (p: Pick<PedidoSite, 'itens'>) => p.itens.reduce((s, i) => s + i.quantidade, 0)

export function pertenceAoFiltro(p: PedidoSite, f: Exclude<FiltroDePedidos, 'sem'>): boolean {
  if (f === 'todos') return true
  if (f === 'ativos') return emAndamento(p.situacao)
  if (f === 'concluidos') return p.situacao === 'concluido'
  return p.situacao === 'cancelado'
}

export const ORIGEM_DO_PEDIDO: Record<PedidoSite['origem'], string> = { site: 'Site', link: 'Link', balcao: 'Balcão' }

export { ROTULO_DA_SITUACAO }
