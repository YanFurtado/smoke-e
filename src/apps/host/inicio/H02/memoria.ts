// Fonte em memória da H02 (testes e vitrine), com os números do desenho do FigCraft.
import { ErroRpc } from '@/lib/rpc'
import type { CaixaAberto, ChamadoH02, FonteH02, ProdutoH02 } from './fonte'
import type { InicioHojeH02 } from './stub-rpc'

export const AGORA_EXEMPLO = '2026-11-24T17:42:00-03:00'

export function hojeExemplo(): InicioHojeH02 {
  return {
    vendido: 3482.5,
    vendas: 47,
    vendas_dav: 41,
    vendas_nfce: 6,
    caixas_abertos: 2,
    produtos_repor: 14,
    por_forma: [
      { forma: 'Pix', tipo: 'pix', valor: 1284.3 },
      { forma: 'Dinheiro', tipo: 'dinheiro', valor: 742 },
      { forma: 'Débito', tipo: 'debito', valor: 618.4 },
      { forma: 'Crédito', tipo: 'credito', valor: 590.8 },
      { forma: 'PRAZO', tipo: 'prazo', valor: 214 },
      { forma: 'Crédito do cliente', tipo: 'credito_cliente', valor: 33 },
    ],
    chamados_pendentes: 3,
    pedidos_site_abertos: 0,
    fiscal: 'Aguarda integração fiscal',
    agora: AGORA_EXEMPLO,
  }
}

export const CAIXAS_EXEMPLO: CaixaAberto[] = [
  { terminal: 1, operador: 'Arthur' },
  { terminal: 2, operador: 'Ana' },
]

export const CHAMADOS_EXEMPLO: ChamadoH02[] = [
  { id: 'c1', categoria: 'Preço', titulo: 'Etiqueta de preço errada na gôndola 2', aberto_por: 'Ana', criado_em: '2026-11-24T09:12:00-03:00', situacao: 'aberto' },
  { id: 'c2', categoria: 'Equipamento', titulo: 'Impressora do Terminal 02 falhando', aberto_por: 'Carla', criado_em: '2026-11-23T18:40:00-03:00', situacao: 'em_andamento' },
  { id: 'c3', categoria: 'Caixa', titulo: 'Conferir sangria de 22/11 do Terminal 01', aberto_por: 'Carla', criado_em: '2026-11-22T21:05:00-03:00', situacao: 'aberto' },
]

const p = (id: string, codigo: number, descricao: string, preco: number, quantidade: number, minimo: number, barras: string | null = null): ProdutoH02 => ({
  id,
  codigo_formatado: String(codigo).padStart(6, '0'),
  codigo_barras: barras,
  descricao,
  preco_venda: preco,
  quantidade,
  minimo,
})

export const REPOR_EXEMPLO: ProdutoH02[] = [
  p('p1', 1021, 'Seda Zomo King Size Rosa', 6.5, 18, 20, '7898959051234'),
  p('p2', 1187, 'Papelito Marrom c/ Piteira + Bandeja', 12, 9, 10, '7898959050015'),
  p('p3', 2210, 'OCB King Size Slim Ultimate', 9.9, 4, 15, '3057067111012'),
  p('p4', 3304, 'Isqueiro Zippo Classic Brushed Chrome', 289, 3, 4, '0041689102000'),
  p('p5', 6264, 'Essência Zomo Strong Mint 50 g', 22, 0, 10, '7898959056264'),
  p('p6', 6301, 'Carvão de coco 1 kg', 24.9, 5, 6),
]

export const CATALOGO_EXEMPLO: ProdutoH02[] = [
  ...REPOR_EXEMPLO,
  p('p7', 4100, 'Piteira de vidro reta', 15, 30, 5, '7890000041001'),
  p('p8', 4101, 'Dichavador metal 4 partes', 49.9, 12, 3, '7890000041018'),
]

export interface OpcoesMemoriaH02 {
  semCaixas?: boolean
  semEstoque?: boolean
  falharHoje?: boolean
  atraso?: number
}

export interface FonteMemoriaH02 extends FonteH02 {
  dados: InicioHojeH02
  chamadas: string[]
  mudar: () => void
}

export function criarFonteMemoriaH02(o: OpcoesMemoriaH02 = {}): FonteMemoriaH02 {
  const ouvintes = new Set<() => void>()
  const esperar = () => new Promise((r) => setTimeout(r, o.atraso ?? 0))
  const f: FonteMemoriaH02 = {
    dados: hojeExemplo(),
    chamadas: [],
    async hoje(lojaId) {
      await esperar()
      f.chamadas.push(`hoje:${lojaId}`)
      if (o.falharHoje) throw new ErroRpc('sem_conexao', 'Sem conexão com o servidor')
      return { ...f.dados, por_forma: f.dados.por_forma.map((x) => ({ ...x })) }
    },
    async caixasAbertos() {
      await esperar()
      if (o.semCaixas) throw new ErroRpc('sem_permissao', 'Você não tem permissão para esta função', 'host.caixas')
      return CAIXAS_EXEMPLO
    },
    async chamados() {
      await esperar()
      return CHAMADOS_EXEMPLO
    },
    async repor() {
      await esperar()
      if (o.semEstoque) throw new ErroRpc('sem_permissao', 'Você não tem permissão para esta função', 'estoque.ver')
      return REPOR_EXEMPLO
    },
    async buscarProdutos(_loja, busca) {
      await esperar()
      if (o.semEstoque) throw new ErroRpc('sem_permissao', 'Você não tem permissão para esta função', 'estoque.ver')
      const b = busca.trim().toLowerCase()
      return CATALOGO_EXEMPLO.filter((x) => !b || x.descricao.toLowerCase().includes(b) || x.codigo_formatado.includes(b) || x.codigo_barras?.startsWith(b))
    },
    assinar(_loja, aoMudar) {
      ouvintes.add(aoMudar)
      return () => ouvintes.delete(aoMudar)
    },
    mudar() {
      for (const a of ouvintes) a()
    },
  }
  return f
}
