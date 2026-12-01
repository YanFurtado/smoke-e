/*
  Pedido do site: monta o p_pedido do loja_criar_pedido (0900/0930/0943) a partir do rascunho e do carrinho, e
  guarda o pedido enviado para a E12 (sessionStorage, por código). O servidor recalcula preço, promoção,
  Pix e taxa e devolve o que gravou (itens, totais, criado_em e a mensagem do WhatsApp): a E12 mostra isso,
  não o que a tela calculou. Se o preço mudou entre o carrinho e o pedido, vale o do servidor.
*/
import type { Json } from '@/lib/supabase/tipos'
import type { PedidoCriado } from '@/lib/rpc'
import type { ItemCarrinho, Sigla } from '@/apps/loja/_moldura/contexto'
import type { EntregaRascunho, PagamentoRascunho, RascunhoPedido } from './rascunho'

export function montarPedido(r: RascunhoPedido, itens: ItemCarrinho[], observacao: string): Json {
  const { taxa: _taxa, ...entrega } = r.entrega ?? { tipo: 'retirada', taxa: 0 }
  void _taxa
  const pagamento = r.pagamento!
  return {
    itens: itens.map((i) => ({ produto_id: i.produtoId, quantidade: i.quantidade })),
    cliente: { nome: r.cliente!.nome, whatsapp: r.cliente!.whatsapp, nascimento: r.cliente!.nascimentoISO },
    entrega: Object.fromEntries(Object.entries(entrega).filter(([, v]) => v !== undefined && v !== '')),
    pagamento: {
      forma: pagamento.forma,
      parcelas: pagamento.forma === 'credito' ? pagamento.parcelas : 1,
      ...(pagamento.forma === 'dinheiro' && pagamento.troco_para ? { troco_para: pagamento.troco_para } : {}),
    },
    observacao: observacao.trim().slice(0, 500),
    ...(r.colaborador ? { colaborador_id: r.colaborador.id } : {}),
    uuid_local: r.uuidLocal,
  } as Json
}

/** Linha do pedido como o servidor gravou (venda_itens). */
export interface ItemEnviado {
  produtoId: string
  nome: string
  quantidade: number
  /** Preço unitário de agora, gravado pelo servidor. */
  precoUnitario: number
  /** Total da linha (quantidade × preço unitário). */
  total: number
}

const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.005

/** Linhas da mensagem do WhatsApp antes do "*Total*": nome, endereço e observação do cliente não entram em outra leitura. */
function linhasDaMensagem(mensagem: string): string[] {
  const linhas = mensagem.split('\n').map((l) => l.trim())
  const fim = linhas.findIndex((l) => l.startsWith('*Total:'))
  return fim === -1 ? linhas : linhas.slice(0, fim + 2) // até "*Pagamento:*", que vem logo depois do total
}

/** Forma de pagamento que o servidor escreveu na mensagem, comparada com a escolhida na tela. null = não deu para ler. */
export function pagamentoConfere(mensagem: string, p: PagamentoRascunho): boolean | null {
  const linha = linhasDaMensagem(mensagem).find((l) => l.startsWith('*Pagamento:*'))
  if (!linha) return null
  const texto = linha.replace('*Pagamento:*', '').trim()
  switch (p.forma) {
    case 'pix':
      return texto === 'Pix'
    case 'credito':
      return texto === (p.parcelas > 1 ? `Cartão de crédito em ${p.parcelas}x sem juros` : 'Cartão de crédito')
    case 'debito':
      return texto === 'Cartão de débito'
    case 'carteira':
      return texto === 'Carteira digital'
    default:
      return texto.startsWith('Dinheiro')
  }
}

/** Entrega ou retirada que o servidor escreveu na mensagem ("*Endereço:*" ou "*Retirada na loja*"), comparada com a da tela. null = não deu para ler. */
export function entregaConfere(mensagem: string, e: EntregaRascunho): boolean | null {
  const linha = linhasDaMensagem(mensagem).find((l) => l.startsWith('*Endereço:*') || l.startsWith('*Retirada na loja*'))
  if (!linha) return null
  return linha.startsWith('*Endereço:*') === (e.tipo === 'entrega')
}

/** Os mesmos produtos nas mesmas quantidades? */
export function itensConferem(servidor: ItemEnviado[], carrinho: Array<Pick<ItemCarrinho, 'produtoId' | 'quantidade'>>): boolean {
  const soma = (linhas: Array<{ produtoId: string; quantidade: number }>) => {
    const m = new Map<string, number>()
    for (const l of linhas) m.set(l.produtoId, (m.get(l.produtoId) ?? 0) + l.quantidade)
    return m
  }
  const a = soma(servidor)
  const b = soma(carrinho)
  return a.size === b.size && [...a].every(([id, q]) => b.get(id) === q)
}

/** O que o servidor devolveu que não bate com o que a tela de pagamento montou: a E12 avisa. */
export interface Conferir {
  /** Total que a tela de pagamento mostrava. */
  totalNaTela: number
  totalDiferente: boolean
  itensDiferentes: boolean
  pagamentoDiferente: boolean
  entregaDiferente: boolean
}

export interface PedidoEnviado {
  versao: 2
  sigla: Sigla
  codigo: string
  /** Total que o servidor calculou (vale este). */
  total: number
  mensagemWhatsApp: string
  /** Só dígitos, com 55: '5587988257595'. */
  whatsappLoja: string
  /** Hora do servidor em que o pedido foi gravado (ISO). */
  criadoEm: string
  itens: ItemEnviado[]
  totais: { subtotal: number; promocao: number; descontoPix: number; taxaEntrega: number }
  /** O pedido já estava no servidor (resposta perdida, ou link do rascunho em outra aba): "Seu pedido anterior já tinha chegado". */
  chegouAntes: boolean
  /** null = confere com a tela. */
  conferir: Conferir | null
  entrega: EntregaRascunho
  pagamento: PagamentoRascunho
  cliente: { nome: string; whatsapp: string; nascimento: string }
  /** Prazo da entrega da loja ("20 a 60 min") na hora do pedido. */
  prazoEntrega: string
}

export interface ContextoPedido {
  sigla: Sigla
  /** Número do WhatsApp da loja, se o servidor não mandar. */
  whatsappLoja: string
  entrega: EntregaRascunho
  pagamento: PagamentoRascunho
  cliente: { nome: string; whatsapp: string; nascimento: string }
  prazoEntrega: string
  /** O carrinho e o total que a tela de pagamento mostrava, para o aviso de diferença. */
  carrinho: Array<Pick<ItemCarrinho, 'produtoId' | 'quantidade'>>
  totalNaTela: number
  chegouAntes: boolean
}

/** Monta o pedido que a E12 mostra com o que o servidor devolveu (loja_criar_pedido ou loja_pedido_por_uuid). */
export function montarPedidoEnviado(criado: PedidoCriado, c: ContextoPedido): PedidoEnviado {
  const itens: ItemEnviado[] = (criado.itens ?? []).map((i) => ({
    produtoId: i.produto_id,
    nome: i.descricao,
    quantidade: Number(i.quantidade),
    precoUnitario: Number(i.preco_unitario),
    total: Number(i.total),
  }))
  const total = Number(criado.total)
  const totalDiferente = !mesmoValor(total, c.totalNaTela)
  const itensDiferentes = !itensConferem(itens, c.carrinho)
  const pagamentoDiferente = pagamentoConfere(criado.mensagem_whatsapp, c.pagamento) === false
  const entregaDiferente = entregaConfere(criado.mensagem_whatsapp, c.entrega) === false
  return {
    versao: 2,
    sigla: c.sigla,
    codigo: criado.codigo,
    total,
    mensagemWhatsApp: criado.mensagem_whatsapp,
    whatsappLoja: (criado.whatsapp_loja || c.whatsappLoja).replace(/\D/g, ''),
    criadoEm: criado.criado_em,
    itens,
    totais: {
      subtotal: Number(criado.subtotal),
      promocao: Number(criado.desconto_promocao),
      descontoPix: Number(criado.desconto_pix),
      taxaEntrega: Number(criado.taxa_entrega),
    },
    chegouAntes: c.chegouAntes,
    conferir: totalDiferente || itensDiferentes || pagamentoDiferente || entregaDiferente ? { totalNaTela: c.totalNaTela, totalDiferente, itensDiferentes, pagamentoDiferente, entregaDiferente } : null,
    entrega: c.entrega,
    pagamento: c.pagamento,
    cliente: c.cliente,
    prazoEntrega: c.prazoEntrega,
  }
}

export const chavePedido = (codigo: string) => `smokehouse.loja.pedido.${codigo}`

export function gravarPedidoEnviado(p: PedidoEnviado) {
  try {
    sessionStorage.setItem(chavePedido(p.codigo), JSON.stringify(p))
  } catch {
    /* sem storage: a E12 mostra só o número e o WhatsApp */
  }
}

export function lerPedidoEnviado(codigo: string): PedidoEnviado | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(chavePedido(codigo)) ?? 'null') as PedidoEnviado | null
    return p && p.versao === 2 && p.codigo === codigo ? p : null
  } catch {
    return null
  }
}
