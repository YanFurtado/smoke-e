/*
  Respostas de exemplo das leituras públicas da loja (lojaLojas, lojaCategorias, lojaCatalogo de src/lib/rpc),
  com os tipos gerados do banco. Os valores espelham os dados de teste do banco (supabase/seed/0001_dados_teste.sql).
  Usadas nos testes: Vitest (rpcLojaExemplo no vi.mock de '@/lib/rpc') e Playwright (prepararLoja simula as RPCs).
  A tela de verdade lê o banco.
*/
import type { Args, Retorno } from '@/lib/rpc/_base'

export type LinhaLojaLojas = Retorno<'loja_lojas'>[number]
export type LinhaLojaCategorias = Retorno<'loja_categorias'>[number]
export type LinhaLojaCatalogo = Retorno<'loja_catalogo'>[number]

export const LOJAS_EXEMPLO: LinhaLojaLojas[] = [
  {
    codigo: 'LEM',
    nome: 'Smoke House LEM',
    cidade: 'Luís Eduardo Magalhães',
    uf: 'BA',
    endereco: 'Av. Juscelino Kubitschek',
    numero: '2063',
    bairro: "Lot. Mimoso D'Oeste I",
    cep: '47850013',
    telefone: '77999879210',
    whatsapp: '5577999879210',
    horarios: { semana: [8, 24], domingo: [10, 22] },
    eta: 'no mesmo dia',
    aberta_agora: true,
    desconto_pix_pct: 5,
    promo_3por2: true,
    bairros: [],
    provisorio: true,
    nome_fantasia: 'Smoke House Tabacaria',
    razao_social: null as unknown as string,
    cnpj: null as unknown as string,
    descricao_curta: 'Tabacaria, vinhos e Tattoo Supply · retirada na loja',
    mapa_url: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House%20Lem&query_place_id=ChIJvbZQ37l3SpMRnX-nYZvazKI',
    google_nota: 5,
    google_avaliacoes: 58,
  },
  {
    codigo: 'PNZ',
    nome: 'Smoke House PNZ',
    cidade: 'Petrolina',
    uf: 'PE',
    endereco: 'R. Joaquim Nabuco',
    numero: '78',
    bairro: 'Centro',
    cep: '56302140',
    telefone: '87988257595',
    whatsapp: '5587988257595',
    horarios: { semana: [8, 23], domingo: [10, 22] },
    eta: '20 a 60 min',
    aberta_agora: true,
    desconto_pix_pct: 5,
    promo_3por2: true,
    bairros: [
      { nome: 'Centro', taxa: 5 },
      { nome: 'Areia Branca', taxa: 7 },
    ],
    provisorio: true,
    nome_fantasia: 'Smoke House Tabacaria',
    razao_social: null as unknown as string,
    cnpj: null as unknown as string,
    descricao_curta: '13 anos no Centro · entrega em 20 a 60 min',
    mapa_url: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House&query_place_id=ChIJywkeWURwcwcRpd-Y7FuCcsg',
    google_nota: 4.6,
    google_avaliacoes: 88,
  },
]

const CATS: Array<[string, number]> = [
  ['Sedas', 1],
  ['Piteiras', 2],
  ['Isqueiros', 3],
  ['Acessórios', 4],
  ['Tattoo Supply', 5],
  ['Vinhos', 6],
  ['Presentes', 7],
  ['Atacado', 8],
  ['Narguilé', 12],
]
const idCategoria = (nome: string) => `00000000-0000-4000-8000-${String(CATS.findIndex(([n]) => n === nome) + 1).padStart(12, '0')}`

// [categoria, marca, descrição, preço, 3 por 2, destaque] (seed do banco, só as categorias visíveis no site)
const PRODUTOS: Array<[string, string, string, number, boolean, boolean]> = [
  ['Sedas', 'Zomo', 'Seda Zomo King Size Brown', 5, true, true],
  ['Sedas', 'Zomo', 'Seda Zomo King Size Rosa', 5, true, false],
  ['Sedas', 'Aleda', 'Seda Aleda KS Clássica Vermelha', 6, false, false],
  ['Sedas', 'Papelito', 'Seda Papelito King Size Brown Large', 7, true, false],
  ['Sedas', 'Papelito', 'Papelito Marrom c/ Piteira + Bandeja', 15, false, true],
  ['Sedas', 'Bem Bolado', 'Seda Bem Bolado KS Large Hemp', 8, true, false],
  ['Sedas', 'OCB', 'OCB King Size Slim Premium', 8, true, true],
  ['Sedas', 'OCB', 'OCB King Size Slim Ultimate', 10, false, false],
  ['Sedas', 'Smoking', 'Seda Smoking King Size Deluxe', 8, false, false],
  ['Sedas', 'Lion Rolling Circus', 'Lion Rolling Circus KS Alfafa', 9, false, false],
  ['Sedas', 'Raw', 'Seda Raw King Size Classic', 10, true, true],
  ['Sedas', 'Raw', 'Seda Raw KS Slim Organic Hemp', 12, false, false],
  ['Sedas', 'Pure Hemp', 'Seda Pure Hemp King Size', 9, false, false],
  ['Atacado', 'Zomo', 'Caixa c/50 Seda Zomo KS Brown', 120, false, false],
  ['Atacado', 'Zomo', 'Caixa c/50 Seda Zomo KS Branca', 100, false, false],
  ['Atacado', 'Zomo', 'Caixa c/25 Seda Zomo Monster KS', 50, false, false],
  ['Atacado', 'Zomo', 'Caixa c/25 Seda Zomo Mini Brown', 40, false, false],
  ['Piteiras', 'Squadafum', 'Piteira de vidro 6 mm', 25, false, false],
  ['Piteiras', 'Bem Bolado', 'Piteira de papel Large bloco c/50', 6, false, false],
  ['Isqueiros', 'Clipper', 'Isqueiro Clipper Grande', 18, false, true],
  ['Isqueiros', 'Zippo', 'Isqueiro Zippo Clássico', 289, false, true],
  ['Isqueiros', 'Smoking', 'Isqueiro maçarico Smoking', 45, false, false],
  ['Acessórios', 'Squadafum', 'Dichavador de metal 4 partes 55 mm', 79, false, true],
  ['Acessórios', 'Raw', 'Bandeja Raw média', 69, false, false],
  ['Acessórios', 'Outras marcas', 'Bolador King Size 110 mm', 15, false, false],
  ['Acessórios', 'Outras marcas', 'Pote hermético de vidro 120 ml', 29, false, false],
  ['Tattoo Supply', 'Linha Tattoo', 'Cartucho tattoo RL caixa c/20', 89, false, false],
  ['Tattoo Supply', 'Linha Tattoo', 'Pele artificial para treino', 29, false, false],
  ['Tattoo Supply', 'Linha Tattoo', 'Filme protetor pós-tattoo 15 cm x 2 m', 49, false, false],
  ['Tattoo Supply', 'Linha Tattoo', 'Pomada cicatrizante 50 g', 35, false, false],
  ['Vinhos', 'Vinhos selecionados', 'Vinho tinto seco 750 ml', 59, false, false],
  ['Vinhos', 'Vinhos selecionados', 'Vinho branco suave 750 ml', 49, false, false],
  ['Presentes', 'Smoke House', 'Kit presente Smoke House', 99, false, true],
  ['Presentes', 'Incensos', 'Incenso Massala sortido 15 varetas', 12, false, false],
  ['Narguilé', 'Outras marcas', 'Narguilé médio completo', 189, false, false],
  ['Narguilé', 'Outras marcas', 'Carvão de coco 1 kg', 22, false, false],
]

/** Catálogo da Frente de exemplo. Na PNZ os vinhos estão em falta (disponível 0), como no site de hoje. */
export function catalogoExemplo(loja: string): LinhaLojaCatalogo[] {
  return PRODUTOS.map(([cat, marca, descricao, preco, promo, destaque], i) => ({
    id: `00000000-0000-4000-9000-${String(i + 1).padStart(12, '0')}`,
    codigo: 1000 + i + 1,
    tamanho: null as unknown as string,
    tipo_papel: null as unknown as string,
    descricao,
    marca,
    categoria_id: idCategoria(cat),
    categoria: cat,
    unidade: cat === 'Atacado' ? 'CX' : descricao.startsWith('Kit') ? 'KIT' : 'UN',
    preco,
    preco_atacado: cat === 'Sedas' ? Math.round(preco * 85) / 100 : (null as unknown as number),
    qtd_min_atacado: cat === 'Sedas' ? 10 : (null as unknown as number),
    foto_path: null as unknown as string,
    disponivel: loja.toUpperCase() === 'PNZ' && cat === 'Vinhos' ? 0 : preco > 150 ? 6 : 25 + ((i + 1) * 7) % 30,
    destaque,
    promocao_3por2: promo,
  }))
}

export function categoriasExemplo(): LinhaLojaCategorias[] {
  return CATS.map(([nome, ordem]) => ({ id: idCategoria(nome), nome, ordem, produtos: PRODUTOS.filter((p) => p[0] === nome).length }))
}

/** Mesmo filtro da RPC: categoria, busca (no nome, marca e categoria, sem acento) e ids. */
export function filtrarCatalogo(linhas: LinhaLojaCatalogo[], args: Partial<Args<'loja_catalogo'>> = {}): LinhaLojaCatalogo[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const b = norm((args.p_busca ?? '').trim())
  return linhas
    .filter((l) => !args.p_categoria_id || l.categoria_id === args.p_categoria_id)
    .filter((l) => !args.p_ids || args.p_ids.includes(l.id))
    .filter((l) => !b || norm(`${l.descricao} ${l.marca} ${l.categoria}`).includes(b))
    .sort((a, c) => Number(c.destaque) - Number(a.destaque))
    .slice(0, args.p_limite ?? 200)
}

/**
 * Para o vi.mock dos testes de unidade:
 *   vi.mock('@/lib/rpc', async (original) => ({ ...(await original<object>()), ...(await import('<...>/_moldura/exemplos-rpc')).rpcLojaExemplo }))
 */
export const rpcLojaExemplo = {
  lojaLojas: async (): Promise<Retorno<'loja_lojas'>> => LOJAS_EXEMPLO.map((l) => ({ ...l })),
  lojaCategorias: async (_args?: Args<'loja_categorias'>): Promise<Retorno<'loja_categorias'>> => categoriasExemplo(),
  lojaCatalogo: async (args: Args<'loja_catalogo'>): Promise<Retorno<'loja_catalogo'>> => filtrarCatalogo(catalogoExemplo(args.p_loja), args),
}
