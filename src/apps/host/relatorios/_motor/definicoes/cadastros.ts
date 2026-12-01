// Relatórios de posição atual, das listas que já existem no banco: Listagem de produtos e Estoque mínimo
// (estoque_lista, Frente e Fundo — D1: não há Matriz), Listagem de clientes (clientes_lista + crédito do
// cliente) e Contas a receber (contas_receber_lista). Não dependem do período: mostram a situação de agora.

import { centavos } from '../formatos'
import type { DadosRelatorio, DefinicaoRelatorio, FiltrosRelatorio, Linha } from '../tipos'
import { rotulo, texto, valor } from './_comum'

type Carregar = (f: FiltrosRelatorio, a: { lojaId: string }) => Promise<DadosRelatorio>
const SEM_PERIODO = { periodo: false, operador: false } as const

interface ItemEstoque {
  id: string
  codigo_formatado: string
  descricao: string
  categoria: string | null
  custo: number
  preco_venda: number
  quantidade: number
  minimo: number
  ativo: boolean
  situacao: string
}

async function estoque(lojaId: string, local: 'frente' | 'fundo', filtro: 'todos' | 'repor'): Promise<ItemEstoque[]> {
  const { estoqueLista } = await import('@/lib/rpc')
  return (await estoqueLista({ p_loja_id: lojaId, p_local: local, p_filtro: filtro })) as unknown as ItemEstoque[]
}

// ── Listagem de produtos ───────────────────────────────────────────────────────
export const listagemProdutos: DefinicaoRelatorio = {
  id: 'listagem-produtos',
  titulo: 'Listagem de produtos',
  categoria: 'Produtos e estoque',
  filtros: { ...SEM_PERIODO, produto: true },
  permissao: 'estoque.ver',
  orientacao: 'paisagem',
  secoes: [
    {
      id: 'produtos',
      agrupar: { chave: 'categoria', subtotal: false },
      total: false,
      colunas: [
        { chave: 'codigo', rotulo: 'Código', tipo: 'codigo' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'custo', rotulo: 'Custo', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'venda', rotulo: 'Venda', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'margem', rotulo: 'Margem', tipo: 'percentual', razaoDe: { numerador: 'lucro', denominador: 'venda' } },
        { chave: 'frente', rotulo: 'Frente', tipo: 'quantidade', total: 'nenhum' },
        { chave: 'fundo', rotulo: 'Fundo', tipo: 'quantidade', total: 'nenhum' },
        { chave: 'situacao', rotulo: 'Situação', tipo: 'texto' },
      ],
      resumo: [
        { rotulo: 'Produtos listados', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        { rotulo: 'Estoque a custo (frente + fundo)', valores: [{ calculo: (ls) => ls.reduce((s, l) => s + Number(l.custoEstoque ?? 0), 0) / 100, tipo: 'dinheiro' }] },
      ],
      celular: { esquerda: ['produto', 'frente'], direita: 'venda' },
      vazio: 'Nenhum produto cadastrado',
    },
  ],
}

export const carregarListagemProdutos: Carregar = async (f, a) => {
  const [frente, fundo] = await Promise.all([estoque(a.lojaId, 'frente', 'todos'), estoque(a.lojaId, 'fundo', 'todos')])
  const noFundo = new Map(fundo.map((p) => [p.id, p]))
  const produtos = frente
    .filter((p) => !f.produtoId || p.id === f.produtoId)
    .map((p): Linha => {
      const qFundo = Number(noFundo.get(p.id)?.quantidade ?? 0)
      const qFrente = Number(p.quantidade ?? 0)
      const custo = centavos(valor(p.custo)) ?? 0
      return {
        codigo: p.codigo_formatado,
        produto: p.descricao,
        categoria: texto(p.categoria) ?? 'Sem categoria',
        custo: valor(p.custo),
        venda: valor(p.preco_venda),
        lucro: ((centavos(valor(p.preco_venda)) ?? 0) - custo) / 100,
        frente: qFrente,
        fundo: qFundo,
        situacao: p.ativo ? (p.situacao === 'repor' ? 'Repor' : 'Normal') : 'Inativo',
        // centavos inteiros: custo × (frente + fundo)
        custoEstoque: custo * (qFrente + qFundo),
      }
    })
  return { produtos }
}

// ── Estoque mínimo e reposição ─────────────────────────────────────────────────
export const estoqueMinimo: DefinicaoRelatorio = {
  id: 'estoque-minimo',
  titulo: 'Estoque mínimo e reposição',
  categoria: 'Produtos e estoque',
  filtros: SEM_PERIODO,
  permissao: 'estoque.ver',
  secoes: [
    {
      id: 'repor',
      total: false,
      colunas: [
        { chave: 'codigo', rotulo: 'Código', tipo: 'codigo' },
        { chave: 'produto', rotulo: 'Produto', tipo: 'texto', peso: 4 },
        { chave: 'frente', rotulo: 'Frente', tipo: 'quantidade' },
        { chave: 'minimo', rotulo: 'Mínimo', tipo: 'quantidade' },
        { chave: 'falta', rotulo: 'Falta', tipo: 'quantidade' },
        { chave: 'fundo', rotulo: 'Fundo', tipo: 'quantidade' },
        { chave: 'reposicao', rotulo: 'Reposição', tipo: 'texto', peso: 3 },
      ],
      resumo: [
        { rotulo: 'Produtos para repor', valores: [{ calculo: { tipo: 'contagem' }, tipo: 'inteiro' }] },
        {
          rotulo: 'Transferem do fundo / precisam de compra',
          valores: [
            { calculo: { tipo: 'contagem', onde: { chave: 'transfere', igual: true } }, tipo: 'inteiro' },
            { calculo: { tipo: 'contagem', onde: { chave: 'compra', igual: true } }, tipo: 'inteiro' },
          ],
        },
      ],
      celular: { esquerda: ['produto', 'reposicao'], direita: 'falta' },
      vazio: 'Nenhum produto ativo com a frente no mínimo ou abaixo',
    },
  ],
}

/** Quanto falta na frente e de onde vem: do fundo, do fundo e compra, ou só compra. Exportada para o teste. */
export function reposicao(frente: number, minimo: number, fundo: number) {
  // regra do "Para repor" do banco (estoque_lista): frente no mínimo ou abaixo. Falta = o que leva ao mínimo.
  const falta = Math.max(0, minimo - frente)
  if (falta === 0) return { falta, transfere: false, compra: false, texto: 'No mínimo' }
  const doFundo = Math.min(falta, Math.max(0, fundo))
  const comprar = falta - doFundo
  const texto = doFundo > 0 ? `Transferir ${doFundo} do fundo${comprar > 0 ? ` e comprar ${comprar}` : ''}` : `Comprar ${comprar}`
  return { falta, transfere: doFundo > 0, compra: comprar > 0, texto }
}

export const carregarEstoqueMinimo: Carregar = async (_f, a) => {
  // só ativos com a frente no mínimo ou abaixo (filtro "repor" do banco); o fundo diz se transfere
  const [frente, fundo] = await Promise.all([estoque(a.lojaId, 'frente', 'repor'), estoque(a.lojaId, 'fundo', 'todos')])
  const noFundo = new Map(fundo.map((p) => [p.id, Number(p.quantidade ?? 0)]))
  return {
    repor: frente.map((p): Linha => {
      const qFundo = noFundo.get(p.id) ?? 0
      const r = reposicao(Number(p.quantidade ?? 0), Number(p.minimo ?? 0), qFundo)
      return {
        codigo: p.codigo_formatado,
        produto: p.descricao,
        frente: Number(p.quantidade ?? 0),
        minimo: Number(p.minimo ?? 0),
        falta: r.falta,
        fundo: qFundo,
        reposicao: r.texto,
        transfere: r.transfere,
        compra: r.compra,
      }
    }),
  }
}

// ── Listagem de clientes ───────────────────────────────────────────────────────
export const listagemClientes: DefinicaoRelatorio = {
  id: 'listagem-clientes',
  titulo: 'Listagem de clientes',
  categoria: 'Clientes',
  filtros: SEM_PERIODO,
  permissao: 'clientes.ver',
  orientacao: 'paisagem',
  secoes: [
    {
      id: 'clientes',
      colunas: [
        { chave: 'nome', rotulo: 'Cliente', tipo: 'texto', peso: 3 },
        { chave: 'telefone', rotulo: 'Telefone', tipo: 'codigo' },
        { chave: 'cidade', rotulo: 'Cidade', tipo: 'texto', peso: 1.5 },
        { chave: 'compras', rotulo: 'Compras', tipo: 'inteiro' },
        { chave: 'gasto', rotulo: 'Total gasto', tipo: 'dinheiro' },
        { chave: 'ultima', rotulo: 'Última compra', tipo: 'data' },
        { chave: 'credito', rotulo: 'Crédito', tipo: 'dinheiro' },
        { chave: 'situacao', rotulo: 'Situação', tipo: 'texto' },
      ],
      celular: { esquerda: ['nome'], direita: 'credito' },
      vazio: 'Nenhum cliente cadastrado',
    },
  ],
}

interface ClienteLista {
  id: string
  nome: string
  telefone: string | null
  cidade: string | null
  uf: string | null
  compras: number
  total_gasto: number
  ultima_compra: string | null
  bloqueado: boolean
}

export const carregarListagemClientes: Carregar = async () => {
  const { clientesLista } = await import('@/lib/rpc')
  const { supabase } = await import('@/lib/supabase/cliente')
  // clientes_lista devolve até 500 por chamada: lê em páginas até acabar
  const todos: ClienteLista[] = []
  for (let offset = 0; offset < 50_000; offset += 500) {
    const pagina = (await clientesLista({ p_filtro: 'todos', p_limite: 500, p_offset: offset })) as unknown as ClienteLista[]
    todos.push(...pagina)
    if (pagina.length < 500) break
  }
  // o crédito do cliente não vem na lista: leitura de clientes (RLS: clientes.ver), só quem tem saldo
  const { data } = await supabase.from('clientes').select('id, credito_saldo').gt('credito_saldo', 0)
  const credito = new Map(((data ?? []) as Array<{ id: string; credito_saldo: number }>).map((c) => [c.id, c.credito_saldo]))
  return {
    clientes: todos.map(
      (c): Linha => ({
        nome: c.nome,
        telefone: texto(c.telefone),
        cidade: c.cidade ? `${c.cidade}${c.uf ? `-${c.uf}` : ''}` : null,
        compras: valor(c.compras),
        gasto: valor(c.total_gasto),
        ultima: c.ultima_compra ? String(c.ultima_compra).slice(0, 10) : null,
        credito: credito.get(c.id) ?? null,
        situacao: c.bloqueado ? 'Bloqueado' : 'Ativo',
      }),
    ),
  }
}

// ── Contas a receber ───────────────────────────────────────────────────────────
export const contasReceber: DefinicaoRelatorio = {
  id: 'contas-receber',
  titulo: 'Contas a receber',
  categoria: 'Clientes',
  filtros: SEM_PERIODO,
  permissao: 'financeiro.receber_ver',
  secoes: [
    {
      id: 'clientes',
      colunas: [
        { chave: 'nome', rotulo: 'Cliente', tipo: 'texto', peso: 3 },
        { chave: 'limite', rotulo: 'Limite', tipo: 'dinheiro', total: 'nenhum' },
        { chave: 'aberto', rotulo: 'Em aberto', tipo: 'dinheiro' },
        { chave: 'vencido', rotulo: 'Vencido', tipo: 'dinheiro' },
        { chave: 'proximo', rotulo: 'Próximo vencimento', tipo: 'data' },
        { chave: 'uso', rotulo: 'Uso do limite', tipo: 'percentual' },
        { chave: 'situacao', rotulo: 'Situação', tipo: 'texto' },
      ],
      celular: { esquerda: ['nome', 'situacao'], direita: 'aberto' },
      vazio: 'Nenhum cliente com conta em aberto',
    },
  ],
}

export const carregarContasReceber: Carregar = async (_f, a) => {
  const { contasReceberLista } = await import('@/lib/rpc')
  const linhas = await contasReceberLista({ p_loja_id: a.lojaId, p_filtro: 'todos' })
  return {
    clientes: linhas.map(
      (l): Linha => ({
        nome: l.nome,
        limite: valor(l.limite),
        aberto: valor(l.em_aberto),
        vencido: valor(l.vencido),
        proximo: texto(l.proximo_vencimento),
        uso: l.uso_limite_pct === null || l.uso_limite_pct === undefined ? null : Number(l.uso_limite_pct) / 100,
        situacao: rotulo(l.situacao),
      }),
    ),
  }
}
