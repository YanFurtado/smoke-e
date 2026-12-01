// Dados de exemplo da H04 (os do desenho no FigCraft), só para os testes e a vitrine.
// respostaLista imita o filtro, a busca e a página de public.clientes_lista para o navegador simulado.
import type { FichaCliente } from '@/lib/rpc'
import type { LinhaCliente } from './regras'

export const AGORA_EXEMPLO = '2026-11-24T14:40:00-03:00'

/** Como o servidor responde hoje (sem o total de vendas do dia). */
export const QUADROS_EXEMPLO = { ativos: 412, novos_no_mes: 38, recorrentes: 57, vendas_identificadas_hoje: 29 }

export const CONTAGENS_EXEMPLO = { todos: 1284, vip: 46, recorrentes: 57, sumidos: 318, inativos: 402, aniversariantes: 9 }

export const REGRAS_EXEMPLO = {
  etiqueta_vip_valor: 1000,
  etiqueta_vip_dias: 30,
  etiqueta_recorrente_semanas: 4,
  etiqueta_sumido_dias: 30,
  etiqueta_inativo_dias: 60,
  etiqueta_aniversario_dias: 7,
}

const id = (n: number) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`

/** Id da Mariana (a lista vem por nome, como no banco: a primeira linha é a Camila). */
export const ID_MARIANA = id(1)

type Exemplo = LinhaCliente & { documento: string }

const linha = (
  n: number,
  nome: string,
  cidade: string,
  uf: string,
  telefone: string,
  ultima: string | null,
  compras: number,
  total: number,
  etiquetas: string[],
  documento: string,
  bloqueado = false,
): Exemplo => ({
  id: id(n),
  nome,
  cidade,
  uf,
  telefone,
  ultima_compra: ultima as string,
  compras,
  total_gasto: total,
  etiquetas,
  bloqueado,
  documento,
})

export const CLIENTES_EXEMPLO: Exemplo[] = [
  linha(1, 'Mariana Albuquerque', 'Petrolina', 'PE', '87988412207', '2026-11-24T10:12:00-03:00', 38, 2418.6, ['aniversario', 'recorrente', 'vip'], '12345678909'),
  linha(2, 'Rafael Coelho Nunes', 'Juazeiro', 'BA', '87991027754', '2026-11-22T16:30:00-03:00', 21, 1104.5, ['recorrente'], '98765432100'),
  linha(3, 'Tabacaria do Porto Ltda', 'Petrolina', 'PE', '8738614410', '2026-11-20T11:05:00-03:00', 64, 8932, ['vip'], '11222333000181'),
  linha(4, 'João Victor Sampaio', 'Petrolina', 'PE', '87981220451', '2026-10-19T15:20:00-03:00', 7, 312.4, ['sumido'], '33344455566'),
  linha(5, 'Larissa Menezes', 'Juazeiro', 'BA', '87996431180', '2026-09-02T09:40:00-03:00', 4, 158, ['inativo'], '44455566677'),
  linha(6, 'Pedro Henrique Brandão', 'Petrolina', 'PE', '87988103369', '2026-11-23T18:10:00-03:00', 2, 96, ['novo'], '55566677788'),
  linha(7, 'Camila Torres Ribeiro', 'Lagoa Grande', 'PE', '87998771402', '2026-11-21T13:00:00-03:00', 15, 688.2, ['recorrente'], '66677788899'),
  linha(8, 'Diego Araújo Lins', 'Petrolina', 'PE', '87984559031', '2026-11-18T17:45:00-03:00', 9, 402, [], '77788899900', true),
]

const normalizar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const ETIQUETA_DO_FILTRO: Record<string, string> = { vip: 'vip', recorrentes: 'recorrente', sumidos: 'sumido', inativos: 'inativo', aniversariantes: 'aniversario' }

/** Resposta de clientes_lista para { p_filtro, p_busca, p_limite, p_offset } (mesma regra do SQL, em miniatura). */
export function respostaLista(corpo: unknown): LinhaCliente[] {
  const { p_filtro = 'todos', p_busca = '', p_limite = 100, p_offset = 0 } = (corpo ?? {}) as { p_filtro?: string; p_busca?: string; p_limite?: number; p_offset?: number }
  const b = normalizar(p_busca.trim())
  const d = p_busca.replace(/\D/g, '')
  return CLIENTES_EXEMPLO.filter((x) => !b || normalizar(x.nome).includes(b) || (d && (x.documento.startsWith(d) || x.telefone.includes(d))))
    .filter((x) => p_filtro === 'todos' || x.etiquetas.includes(ETIQUETA_DO_FILTRO[p_filtro]))
    .sort((a, c) => normalizar(a.nome).localeCompare(normalizar(c.nome)))
    .slice(p_offset, p_offset + p_limite)
    .map(({ documento: _d, ...l }) => l)
}

const compras = (lista: [string, string, number, number][]) => lista.map(([quando, tipo, numero, total], i) => ({ venda_id: `v${i}`, tipo, numero, finalizada_em: quando, total }))

export const FICHA_MARIANA: FichaCliente = {
  id: id(1),
  nome: 'Mariana Albuquerque',
  telefone: '87988412207',
  documento: '12345678909',
  email: 'mariana.alb@gmail.com',
  nascimento: '1994-11-27',
  cidade: 'Petrolina',
  uf: 'PE',
  aceita_ofertas: true,
  observacao: 'Prefere seda brown. Avisar quando chegar Zomo Love 66',
  sempre_vip: true,
  bloqueado: false,
  cliente_desde: '2024-03-12',
  etiquetas: ['aniversario', 'recorrente', 'vip'],
  compras: 38,
  total_gasto: 2418.6,
  ticket_medio: 63.65,
  ultima_compra: '2026-11-24T10:12:00-03:00',
  ultimas_compras: compras([
    ['2026-11-24T10:12:00-03:00', 'dav', 4871, 76],
    ['2026-11-17T15:00:00-03:00', 'dav', 4702, 54],
    ['2026-11-10T11:30:00-03:00', 'nfce', 331, 118.9],
    ['2026-11-03T17:20:00-03:00', 'dav', 4433, 41],
    ['2026-10-27T09:50:00-03:00', 'dav', 4290, 63.5],
  ]),
  top_produtos: [
    { produto_id: 'p1', descricao: 'Seda Zomo King Size Brown', quantidade: 38 },
    { produto_id: 'p2', descricao: 'Essência Zomo Love 66 50 g', quantidade: 21 },
    { produto_id: 'p3', descricao: 'Carvão de coco Zomo 1 kg', quantidade: 12 },
    { produto_id: 'p4', descricao: 'Papelito Marrom c/ Piteira', quantidade: 9 },
    { produto_id: 'p5', descricao: 'Isqueiro Clipper Largo', quantidade: 6 },
  ],
  credito_saldo: 42,
  prazo: { limite: 500, em_aberto: 214, disponivel: 286, bloqueado: false, vencido: false },
  aniversario: { dias: 3, completa: 32 },
}

/** Ficha de qualquer outro cliente do exemplo: os dados da linha e o resto do modelo. */
export function respostaFicha(corpo: unknown): FichaCliente {
  const cid = (corpo as { p_cliente_id?: string })?.p_cliente_id
  const l = CLIENTES_EXEMPLO.find((x) => x.id === cid)
  if (!l || l.id === FICHA_MARIANA.id) return FICHA_MARIANA
  return {
    ...FICHA_MARIANA,
    id: l.id,
    nome: l.nome,
    telefone: l.telefone,
    documento: l.documento,
    cidade: l.cidade,
    uf: l.uf,
    email: null,
    nascimento: null,
    aniversario: null,
    observacao: null,
    sempre_vip: false,
    bloqueado: l.bloqueado,
    etiquetas: l.etiquetas as FichaCliente['etiquetas'],
    compras: l.compras,
    total_gasto: l.total_gasto,
    ticket_medio: l.compras ? Math.round((l.total_gasto / l.compras) * 100) / 100 : 0,
    ultima_compra: l.ultima_compra,
    ultimas_compras: [],
    top_produtos: [],
    credito_saldo: 0,
    prazo: { limite: 0, em_aberto: 0, disponivel: 0, bloqueado: false, vencido: false },
  }
}

export const EXCLUSOES_EXEMPLO = [
  { id: 'x1', excluido_em: '2026-11-20T15:42:00-03:00', quem: 'Lucas', motivo: 'cadastro_duplicado', descricao: null },
  { id: 'x2', excluido_em: '2026-11-02T09:10:00-03:00', quem: 'Lucas', motivo: 'outro', descricao: 'Pediu para sair da base por telefone' },
]
