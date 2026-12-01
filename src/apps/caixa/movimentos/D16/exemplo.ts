// Dados de exemplo dos DAVs emitidos (testes e capturas): PNZ em 24/11/2026, no formato que o banco devolve.
import type { VendaDetalhe } from './banco'

export const AGORA = '2026-11-24T18:05:00-03:00'

type Linha = {
  id: string
  numero: number
  serie: number
  finalizada_em: string
  cliente: string | null
  pagamento: string
  vendedor: string
  desconto: number
  total: number
  situacao: string
  devolvido: boolean
  terminal: number
  nfce_situacao: string | null
  chave: string | null
}

const l = (numero: number, hora: string, cliente: string | null, pagamento: string, vendedor: string, desconto: number, total: number, situacao = 'finalizada', devolvido = false): Linha => ({
  id: `v-${numero}`,
  numero,
  serie: 0,
  finalizada_em: `2026-11-24T${hora}:00-03:00`,
  cliente,
  pagamento,
  vendedor,
  desconto,
  total,
  situacao,
  devolvido,
  terminal: 1,
  nfce_situacao: null,
  chave: null,
})

export const LISTA: Linha[] = [
  l(1486, '17:58', null, 'Dinheiro', 'Arthur', 0, 18),
  l(1485, '17:41', 'Pedro Brandão', 'Crédito', 'Ana', 0, 289),
  l(1484, '17:30', null, 'Pix', 'Arthur', 0, 39.9, 'cancelada'),
  l(1483, '17:22', 'Tabacaria do Porto', 'Débito', 'Arthur', 12, 228),
  l(1482, '17:12', 'Mariana Albuquerque', 'Pix + Dinheiro + Débito', 'Arthur', 5, 95),
  l(1481, '16:55', 'João Sampaio', 'PRAZO', 'Ana', 10, 324),
  l(1480, '16:31', null, 'Dinheiro', 'Arthur', 0, 15),
  l(1479, '15:40', 'Larissa Menezes', 'Pix', 'Arthur', 0, 66, 'finalizada', true),
  l(1478, '14:47', 'Rafael Coelho', 'Débito', 'Ana', 0, 52),
  l(1477, '14:20', null, 'Pix', 'Arthur', 0, 34),
  l(1476, '13:58', 'Mariana Albuquerque', 'Crédito', 'Arthur', 0, 118),
  l(1475, '13:31', null, 'Dinheiro', 'Ana', 0, 22.5, 'importada'),
]

export function detalheExemplo(id = 'v-1479'): VendaDetalhe {
  const linha = LISTA.find((x) => x.id === id) ?? LISTA[7]
  const base = {
    id: linha.id,
    loja_id: 'loja-pnz',
    terminal_id: 'term-pnz-01',
    caixa_id: 'cx-1',
    tipo: 'dav' as const,
    origem: 'caixa' as const,
    numero: linha.numero,
    serie: 0,
    situacao: linha.situacao as VendaDetalhe['situacao'],
    cliente_id: linha.cliente ? 'c-1' : null,
    cpf_na_nota: null,
    observacao: null,
    qtd_itens: 4,
    subtotal: 66,
    desconto_itens: 0,
    desconto_valor: 0,
    acrescimo_valor: 0,
    total: 66,
    credito_troca: 0,
    troco: 0,
    devolvido_valor: linha.devolvido ? 18 : 0,
    aberta_em: linha.finalizada_em,
    finalizada_em: linha.finalizada_em,
    cancelada_em: null,
    origem_dav_id: null,
    nfce_importada_id: null,
    loja: { codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House Tabacaria', razao_social: null, cnpj: null, ie: null, endereco: null, numero: null, bairro: null, cidade: 'Petrolina', uf: 'PE', telefone: null, provisorio: true },
    terminal: { numero: 1, nome: 'Terminal 01' },
    operador: linha.vendedor,
    caixa_de: 'Arthur',
    cliente: linha.cliente ? { id: 'c-1', nome: linha.cliente, telefone: '(87) 99643-1180', documento: null } : null,
    itens: [
      { id: 'i1', produto_id: 'p1', codigo: 4401, descricao: 'Carvão de coco Zomo 1 kg', unidade: 'UN', quantidade: 1, preco_tabela: 32, preco_unitario: 32, total: 32, cancelado: false, criado_em: linha.finalizada_em },
      { id: 'i2', produto_id: 'p2', codigo: 5514, descricao: 'Essência Zomo Love 66 50 g', unidade: 'UN', quantidade: 1, preco_tabela: 18, preco_unitario: 18, total: 18, cancelado: false, criado_em: linha.finalizada_em },
      { id: 'i3', produto_id: 'p3', codigo: 3301, descricao: 'OCB King Size Slim Premium', unidade: 'UN', quantidade: 2, preco_tabela: 8, preco_unitario: 8, total: 16, cancelado: false, criado_em: linha.finalizada_em },
    ],
    pagamentos: [{ id: 'pg1', forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', valor: 66, parcelas: 1, ativo: true }],
    titulos: [],
    cancelamento: null,
    devolucoes: linha.devolvido ? [{ id: 'd1', numero: 12, valor_total: 18, criado_em: '2026-11-24T16:10:00-03:00' }] : [],
    nfce: null,
    ticket_troca: null,
    data_limite_troca: null,
  }
  return base
}
