/*
  Pedido do site: monta o p_pedido do loja_criar_pedido (0900/0930) a partir do rascunho e do carrinho, e
  guarda o pedido enviado para a E12 (sessionStorage, por código). O servidor recalcula preço, promoção,
  Pix e taxa; o que fica aqui é o que a E12 mostra e o texto que vai para o WhatsApp da loja.
  A E12 mostra o que o servidor devolveu (código, total e a mensagem, da qual saem itens e totais), não o que
  a tela calculou: se o preço mudou entre o carrinho e o pedido, vale o do servidor.
*/
import type { Json } from '@/lib/supabase/tipos'
import type { ItemCarrinho, Sigla } from '@/apps/loja/_moldura/contexto'
import type { EntregaRascunho, PagamentoRascunho, RascunhoPedido } from './rascunho'
import type { Totais } from './totais'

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

/** O pedido sem o uuid_local: igual enquanto nada mudou (ver prepararTentativa em rascunho.ts). */
export function assinaturaPedido(pedido: Json): string {
  const { uuid_local: _uuid, ...resto } = pedido as Record<string, Json>
  void _uuid
  return JSON.stringify(resto)
}

export interface ItemEnviado {
  nome: string
  quantidade: number
  /** Total da linha (quantidade × preço de agora), como o servidor gravou. */
  total: number
}

/** Itens e totais lidos da mensagem do WhatsApp que o servidor montou (interno.mensagem_pedido). */
export interface PedidoDaMensagem {
  itens: ItemEnviado[]
  subtotal: number
  promocao: number
  descontoPix: number
  taxaEntrega: number
  total: number
}

/** "R$ 1.234,56" ou "R$ 1,234.56" (depende do idioma do banco) → 1234.56. O servidor sempre manda duas casas. */
function lerReais(texto: string): number | null {
  const t = texto.replace(/R\$/g, '').trim()
  const m = /^(\d[\d.,]*?)(?:[.,](\d{2}))?$/.exec(t)
  if (!m) return null
  const inteiro = m[1].replace(/\D/g, '')
  return Number(`${inteiro}.${m[2] ?? '00'}`)
}

const VALOR = String.raw`(R\$\s*[\d.,]+)`

/**
  Lê itens e totais da mensagem do servidor. null se não reconhecer o formato (a tela então usa o que calculou).
  Formato: "• 2x Nome — R$ 10,00", "Subtotal: R$ …", "Promoção 3 por 2: -R$ …", "Desconto Pix: -R$ …",
  "Entrega: R$ …|Grátis", "*Total: R$ …*".
*/
export function lerMensagemPedido(mensagem: string): PedidoDaMensagem | null {
  const itens: ItemEnviado[] = []
  const achado: Partial<Record<'subtotal' | 'promocao' | 'descontoPix' | 'taxaEntrega' | 'total', number>> = {}
  const campo = (linha: string, rotulo: string, sinal = '') => {
    const v = new RegExp(String.raw`^${rotulo}:\s*${sinal}${VALOR}$`).exec(linha)?.[1]
    return v === undefined ? undefined : (lerReais(v) ?? undefined)
  }
  // Só lê entre "*Itens*" e "*Total*": nome, endereço e observação do cliente ficam fora da leitura.
  let fase: 'antes' | 'itens' | 'contas' = 'antes'
  for (const linha of mensagem.split('\n').map((l) => l.trim())) {
    if (fase === 'antes') {
      if (linha === '*Itens*') fase = 'itens'
      continue
    }
    if (fase === 'itens') {
      const item = new RegExp(String.raw`^•\s*(\d+)x\s+(.+)\s+—\s+${VALOR}$`).exec(linha)
      if (item) {
        const total = lerReais(item[3])
        if (total === null) return null
        itens.push({ nome: item[2].trim(), quantidade: Number(item[1]), total })
        continue
      }
      const subtotal = campo(linha, 'Subtotal')
      if (subtotal === undefined) continue
      achado.subtotal = subtotal
      fase = 'contas'
      continue
    }
    const promocao = campo(linha, 'Promoção 3 por 2', '-')
    const pix = campo(linha, 'Desconto Pix', '-')
    const entrega = campo(linha, 'Entrega')
    const total = /^\*Total:\s*(R\$\s*[\d.,]+)\*$/.exec(linha)?.[1]
    if (promocao !== undefined) achado.promocao = promocao
    else if (pix !== undefined) achado.descontoPix = pix
    else if (entrega !== undefined) achado.taxaEntrega = entrega
    else if (/^Entrega:\s*Grátis$/.test(linha)) achado.taxaEntrega = 0
    else if (total) {
      achado.total = lerReais(total) ?? undefined
      break
    }
  }
  if (!itens.length || achado.subtotal === undefined || achado.total === undefined) return null
  return { itens, subtotal: achado.subtotal, promocao: achado.promocao ?? 0, descontoPix: achado.descontoPix ?? 0, taxaEntrega: achado.taxaEntrega ?? 0, total: achado.total }
}

/** Forma de pagamento que o servidor escreveu na mensagem, comparada com a escolhida na tela. null = não deu para ler. */
export function pagamentoConfere(mensagem: string, p: PagamentoRascunho): boolean | null {
  const linha = mensagem
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('*Pagamento:*'))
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

export interface PedidoEnviado {
  versao: 1
  sigla: Sigla
  codigo: string
  /** Total que o servidor calculou (vale este). */
  total: number
  mensagemWhatsApp: string
  /** Só dígitos, com 55: '5587988257595'. */
  whatsappLoja: string
  /** Itens e contas lidos do que o servidor devolveu. null = não deu para ler: a E12 mostra só o total e a mensagem. */
  itens: ItemEnviado[] | null
  totais: Pick<Totais, 'subtotal' | 'promocao' | 'descontoPix' | 'taxaEntrega'> | null
  /**
    O pedido que o servidor devolveu não é o que a tela de pagamento montou (pedido que já existia com o mesmo
    uuid_local, ou preço que mudou no meio): a E12 avisa a pessoa. null = confere.
  */
  conferir: { totalNaTela: number; totalDiferente: boolean; pagamentoDiferente: boolean } | null
  entrega: EntregaRascunho
  pagamento: PagamentoRascunho
  cliente: { nome: string; whatsapp: string; nascimento: string }
  /** Prazo da entrega da loja ("20 a 60 min") na hora do pedido. */
  prazoEntrega: string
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
    return p && p.versao === 1 && p.codigo === codigo ? p : null
  } catch {
    return null
  }
}
