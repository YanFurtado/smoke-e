// Só para testes (Vitest e Playwright): um "banco" em memória com as mesmas regras de venda aberta que as
// RPCs (abrir_venda, vendas_abertas, lancar_item, venda_detalhe, buscar_produtos, cancelar_item,
// cancelar_venda_aberta). Serve para dois terminais dividirem o mesmo estado e a reserva da frente.
// Não entra no app: nenhum arquivo da tela importa daqui.

export interface ProdutoFalso {
  id: string
  codigo: number
  descricao: string
  codigo_barras: string
  preco: number
  frente: number
  fundo: number
  minimo: number
  foto_path?: string | null
}

interface ItemFalso {
  id: string
  produto_id: string
  quantidade: number
  preco: number
  cancelado: boolean
  ordem: number
}

interface VendaFalsa {
  id: string
  terminal_id: string
  loja_id: string
  tipo: 'dav' | 'nfce'
  situacao: 'aberta' | 'cancelada' | 'finalizada'
  ordem: number
  cliente: { id: string; nome: string; documento: string | null } | null
  itens: ItemFalso[]
}

export class ErroFalso extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem)
  }
}

export const PRODUTOS_TESTE: ProdutoFalso[] = [
  { id: 'p-6264', codigo: 6264, descricao: 'Seda Zomo King Size Brown', codigo_barras: '7898950236264', preco: 5, frente: 40, fundo: 20, minimo: 6 },
  { id: 'p-4120', codigo: 4120, descricao: 'Papelito Marrom c/ Piteira + Bandeja', codigo_barras: '7898950234120', preco: 15, frente: 12, fundo: 0, minimo: 2 },
  { id: 'p-2210', codigo: 2210, descricao: 'Isqueiro Clipper Largo Estampado', codigo_barras: '8412765522100', preco: 14, frente: 30, fundo: 10, minimo: 5 },
  { id: 'p-5514', codigo: 5514, descricao: 'Essência Zomo Love 66 50 g', codigo_barras: '7898950235514', preco: 18, frente: 9, fundo: 4, minimo: 2 },
  { id: 'p-7702', codigo: 7702, descricao: 'Piteira de vidro Squadafum 6 mm', codigo_barras: '7898950237702', preco: 25, frente: 6, fundo: 2, minimo: 1 },
  { id: 'p-9001', codigo: 9001, descricao: 'Narguilé Triton Mini', codigo_barras: '7898950239001', preco: 189, frente: 1, fundo: 3, minimo: 0 },
]

export type MudancaFalsa = { tabela: 'vendas' | 'reservas'; venda: { id: string; terminal_id: string; loja_id: string; tipo: string } }

export function criarServidorFalso(produtos: ProdutoFalso[] = PRODUTOS_TESTE, lojaId = 'loja-pnz') {
  const catalogo = produtos.map((p) => ({ ...p }))
  const vendas: VendaFalsa[] = []
  const ouvintes = new Set<(m: MudancaFalsa) => void>()
  let seq = 0

  const ativos = (v: VendaFalsa) => v.itens.filter((i) => !i.cancelado)
  const qtd = (v: VendaFalsa) => ativos(v).reduce((s, i) => s + i.quantidade, 0)
  const total = (v: VendaFalsa) => Math.round(ativos(v).reduce((s, i) => s + i.quantidade * i.preco, 0) * 100) / 100
  const reservado = (produtoId: string) =>
    vendas.filter((v) => v.situacao === 'aberta').reduce((s, v) => s + ativos(v).filter((i) => i.produto_id === produtoId).reduce((a, i) => a + i.quantidade, 0), 0)

  const avisar = (v: VendaFalsa, reservas = true) => {
    const venda = { id: v.id, terminal_id: v.terminal_id, loja_id: v.loja_id, tipo: v.tipo }
    for (const fn of ouvintes) {
      fn({ tabela: 'vendas', venda })
      if (reservas) fn({ tabela: 'reservas', venda })
    }
  }

  const aberta = (id: string) => {
    const v = vendas.find((x) => x.id === id)
    if (!v) throw new ErroFalso('venda_inexistente', 'Venda não encontrada')
    if (v.situacao !== 'aberta') throw new ErroFalso('venda_nao_aberta', 'Esta venda já foi finalizada ou cancelada')
    return v
  }

  const api = {
    produtos: catalogo,
    vendas,
    assinar(fn: (m: MudancaFalsa) => void) {
      ouvintes.add(fn)
      return () => void ouvintes.delete(fn)
    },

    abrirVenda(terminalId: string, tipo: 'dav' | 'nfce' = 'dav'): string {
      const doTerminal = vendas.filter((v) => v.terminal_id === terminalId && v.tipo === tipo && v.situacao === 'aberta')
      const vazia = doTerminal.find((v) => qtd(v) === 0)
      if (vazia) return vazia.id
      if (doTerminal.length >= 4) throw new ErroFalso('limite_vendas', 'Máximo de 4 vendas abertas por caixa')
      const v: VendaFalsa = { id: `venda-${++seq}`, terminal_id: terminalId, loja_id: lojaId, tipo, situacao: 'aberta', ordem: seq, cliente: null, itens: [] }
      vendas.push(v)
      avisar(v, false)
      return v.id
    },

    vendasAbertas(terminalId: string, tipo: 'dav' | 'nfce' = 'dav') {
      return vendas
        .filter((v) => v.terminal_id === terminalId && v.tipo === tipo && v.situacao === 'aberta')
        .sort((a, b) => a.ordem - b.ordem)
        .map((v, i) => ({
          id: v.id,
          posicao: i + 1,
          qtd_itens: qtd(v),
          total: total(v),
          credito_troca: 0,
          cliente_id: v.cliente?.id ?? (null as unknown as string),
          cliente_primeiro_nome: v.cliente ? v.cliente.nome.split(' ')[0] : (null as unknown as string),
          aberta_em: new Date(Date.UTC(2026, 11, 1, 13, 0, v.ordem)).toISOString(),
        }))
    },

    lancar(vendaId: string, produtoId: string, quantidade = 1) {
      const v = aberta(vendaId)
      if (!Number.isInteger(quantidade) || quantidade <= 0) throw new ErroFalso('quantidade_invalida', 'Só quantidade inteira maior que zero')
      const p = catalogo.find((x) => x.id === produtoId)
      if (!p) throw new ErroFalso('produto_inativo', 'Produto inativo ou não encontrado')
      const disponivel = p.frente - reservado(p.id)
      if (disponivel < quantidade) {
        const msg =
          disponivel > 0
            ? `Só há ${disponivel} disponível na frente de loja`
            : p.fundo > 0
              ? `Sem estoque na frente de loja. Há ${p.fundo} no fundo de loja: peça a reposição`
              : 'Em falta na frente e no fundo'
        throw new ErroFalso('sem_estoque_frente', msg)
      }
      const item: ItemFalso = { id: `item-${++seq}`, produto_id: p.id, quantidade, preco: p.preco, cancelado: false, ordem: seq }
      v.itens.push(item)
      avisar(v)
      const resto = disponivel - quantidade
      return {
        item_id: item.id,
        preco_unitario: p.preco,
        total_venda: total(v),
        qtd_itens: qtd(v),
        disponivel_frente: resto,
        minimo_frente: p.minimo,
        alerta_estoque: p.minimo > 0 && resto <= p.minimo ? `${p.descricao} ficou com ${resto} na frente · mínimo ${p.minimo}` : null,
      }
    },

    detalhe(vendaId: string) {
      const v = vendas.find((x) => x.id === vendaId)
      if (!v) throw new ErroFalso('venda_inexistente', 'Venda não encontrada')
      return {
        id: v.id,
        loja_id: v.loja_id,
        terminal_id: v.terminal_id,
        tipo: v.tipo,
        situacao: v.situacao,
        cliente_id: v.cliente?.id ?? null,
        cliente: v.cliente ? { ...v.cliente, telefone: null } : null,
        qtd_itens: qtd(v),
        subtotal: total(v),
        total: total(v),
        credito_troca: 0,
        observacao: null,
        itens: v.itens.map((i) => {
          const p = catalogo.find((x) => x.id === i.produto_id)!
          return {
            id: i.id,
            produto_id: p.id,
            codigo: p.codigo,
            descricao: p.descricao,
            unidade: 'UN',
            quantidade: i.quantidade,
            preco_tabela: i.preco,
            preco_unitario: i.preco,
            total: i.quantidade * i.preco,
            cancelado: i.cancelado,
            criado_em: new Date(Date.UTC(2026, 11, 1, 13, 0, i.ordem)).toISOString(),
          }
        }),
      }
    },

    buscar(texto: string) {
      const t = texto.trim()
      if (!/^\d+$/.test(t)) {
        const n = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        return catalogo.filter((p) => p.descricao.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(n)).map((p) => linhaBusca(p, false))
      }
      return catalogo
        .filter((p) => p.codigo_barras.startsWith(t) || (t.length <= 9 && p.codigo === Number(t)))
        .map((p) => linhaBusca(p, p.codigo_barras === t || (t.length <= 9 && p.codigo === Number(t))))
    },

    cancelarItem(itemId: string) {
      const v = vendas.find((x) => x.itens.some((i) => i.id === itemId))
      if (!v) throw new ErroFalso('item_inexistente', 'Item não encontrado')
      aberta(v.id)
      const it = v.itens.find((i) => i.id === itemId)!
      if (it.cancelado) throw new ErroFalso('item_cancelado', 'Este item já foi cancelado')
      it.cancelado = true
      avisar(v)
    },

    cancelarCupom(vendaId: string) {
      const v = aberta(vendaId)
      v.itens.forEach((i) => (i.cancelado = true))
      v.situacao = 'cancelada'
      avisar(v)
    },

    definirCliente(vendaId: string, cliente: VendaFalsa['cliente']) {
      const v = aberta(vendaId)
      v.cliente = cliente
      avisar(v, false)
    },
  }

  function linhaBusca(p: ProdutoFalso, exato: boolean) {
    const r = reservado(p.id)
    return {
      id: p.id,
      codigo: p.codigo,
      codigo_formatado: String(p.codigo).padStart(6, '0'),
      descricao: p.descricao,
      unidade: 'UN',
      codigo_barras: p.codigo_barras,
      preco_venda: p.preco,
      preco_atacado: null as unknown as number,
      qtd_min_atacado: null as unknown as number,
      desconto_max_pct: 0,
      foto_path: (p.foto_path ?? null) as unknown as string,
      categoria: 'Acessórios',
      marca: 'Zomo',
      frente: p.frente,
      fundo: p.fundo,
      reservado: r,
      disponivel: Math.max(p.frente - r, 0),
      minimo_frente: p.minimo,
      exato,
    }
  }

  return api
}

export type ServidorFalso = ReturnType<typeof criarServidorFalso>
