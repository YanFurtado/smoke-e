// DAVs fictícios da N08 (testes, página de teste e capturas), como a tela usa e como o banco devolve.
import type { VendaDetalhe } from '@/lib/rpc'
import type { DavSemNota } from './dados'

const id = (n: number) => `00000000-0000-4000-8000-0000000048${String(n).padStart(2, '0')}`

export const DAVS: DavSemNota[] = [
  { id: id(12), numero: 4812, finalizadaEm: '2026-11-24T17:42:10-03:00', cliente: 'Mariana Albuquerque', pagamento: 'Pix + Dinheiro', total: 95 },
  { id: id(9), numero: 4809, finalizadaEm: '2026-11-24T16:58:00-03:00', cliente: null, pagamento: 'Dinheiro', total: 18 },
  { id: id(5), numero: 4805, finalizadaEm: '2026-11-24T16:20:00-03:00', cliente: 'Rafael Coelho Nunes', pagamento: 'Débito', total: 64 },
  { id: id(98), numero: 4798, finalizadaEm: '2026-11-24T15:31:00-03:00', cliente: null, pagamento: 'Pix', total: 25 },
]

/** Id da venda da NFC-e (a cópia) e da NFC-e, depois de importar o DAV 004812. */
export const VENDA_NFCE_ID = '00000000-0000-4000-8000-0000000000b1'
export const NFCE_ID = '00000000-0000-4000-8000-000000004824'

const itens = (n: number) =>
  Array.from({ length: n }, (_, k) => ({
    id: `i${k}`, produto_id: `p${k}`, codigo: 6264 + k, descricao: `Produto ${k + 1}`, unidade: 'UN', quantidade: 1, preco_tabela: 10, preco_unitario: 10, total: 10, cancelado: false, criado_em: '2026-11-24T17:30:00-03:00',
  }))

/** Detalhe (venda_detalhe) do DAV 004812: 7 itens, Pix + Dinheiro, R$ 95,00, CPF na nota. */
export function detalheDav(d: DavSemNota = DAVS[0], extra: Partial<VendaDetalhe> = {}): VendaDetalhe {
  const cpf = d.cliente ? '12345678909' : null
  return {
    id: d.id, loja_id: 'loja-pnz', terminal_id: 'term-pnz-01', caixa_id: 'cx-1', tipo: 'dav', origem: 'caixa', numero: d.numero, serie: 0, situacao: 'finalizada',
    cliente_id: d.cliente ? 'cli-1' : null, cpf_na_nota: cpf, observacao: null, qtd_itens: d.id === DAVS[0].id ? 7 : 2, subtotal: d.total, desconto_itens: 0, desconto_valor: 0, acrescimo_valor: 0,
    total: d.total, credito_troca: 0, troco: 0, devolvido_valor: 0, aberta_em: d.finalizadaEm, finalizada_em: d.finalizadaEm, cancelada_em: null, origem_dav_id: null, nfce_importada_id: null,
    loja: { codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', razao_social: null, cnpj: null, ie: null, endereco: null, numero: null, bairro: null, cidade: 'Petrolina', uf: 'PE', telefone: null, provisorio: true },
    terminal: { numero: 1, nome: 'Terminal 01' }, operador: 'Arthur', caixa_de: 'Arthur',
    cliente: d.cliente ? { id: 'cli-1', nome: d.cliente, telefone: null, documento: cpf } : null,
    itens: itens(d.id === DAVS[0].id ? 7 : 2),
    pagamentos: d.pagamento
      ? d.pagamento.split(' + ').map((forma, k) => ({ id: `pg${k}`, forma_id: `f${k}`, forma, tipo: 'outro', valor: d.total / d.pagamento!.split(' + ').length, parcelas: 1, ativo: true }))
      : [],
    titulos: [], cancelamento: null, devolucoes: [], nfce: null, ticket_troca: null, data_limite_troca: null,
    ...extra,
  }
}

/** A venda da NFC-e criada pela importação, com a NFC-e dentro (como venda_detalhe devolve). */
export function detalheNfceImportada(): VendaDetalhe {
  return detalheDav(DAVS[0], {
    id: VENDA_NFCE_ID, tipo: 'nfce', serie: 1, numero: 4824, origem_dav_id: DAVS[0].id,
    nfce: { id: NFCE_ID, serie: 1, numero: 4824, chave: null, protocolo: null, situacao: 'pendente' },
  })
}

/** Linhas de vendas_emitidas (o banco) para os DAVs. */
export function linhasVendasEmitidas(davs: DavSemNota[] = DAVS) {
  return davs.map((d) => ({
    id: d.id, numero: d.numero, serie: 0, finalizada_em: d.finalizadaEm, cliente: d.cliente, pagamento: d.pagamento, vendedor: 'Arthur', desconto: 0,
    total: d.total, situacao: 'finalizada', devolvido: false, terminal: 1, nfce_situacao: null, chave: null,
  }))
}
