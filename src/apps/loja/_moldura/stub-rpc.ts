/*
  Stub de lojaLojas() e lojaCategorias() de src/lib/rpc/loja.ts (public.loja_lojas e public.loja_categorias,
  ECO-01, 0900_loja.sql e 0910_loja_publico.sql), com as mesmas assinaturas e os mesmos tipos.
  Para trocar pelo banco: em dados.ts, importar de '@/lib/rpc' em vez de './stub-rpc' (mais nada muda).
  Os testes de ponta a ponta então precisam de 'loja_lojas' e 'loja_categorias' em rpcsDeLeitura ou de
  simularRpc (prepararLoja em preparar-e2e.ts já simula as duas).
  Valores: os do banco (0100_empresa_acesso.sql, 0900_loja.sql) e as categorias do site de hoje.
*/
import type { Args, Retorno } from '@/lib/rpc/_base'

export type LinhaLojaLojas = Retorno<'loja_lojas'>[number]
export type LinhaLojaCategorias = Retorno<'loja_categorias'>[number]

export const LOJAS_EXEMPLO: LinhaLojaLojas[] = [
  {
    nome_fantasia: null as unknown as string, razao_social: null as unknown as string, cnpj: null as unknown as string, descricao_curta: null as unknown as string, mapa_url: null as unknown as string, google_nota: null as unknown as number, google_avaliacoes: null as unknown as number, 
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
  },
  {
    nome_fantasia: null as unknown as string, razao_social: null as unknown as string, cnpj: null as unknown as string, descricao_curta: null as unknown as string, mapa_url: null as unknown as string, google_nota: null as unknown as number, google_avaliacoes: null as unknown as number, 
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
  },
]

// CATS de smokehouse-ecommerce/src/app.js e a contagem de produtos de lá
export const CATEGORIAS_EXEMPLO: LinhaLojaCategorias[] = [
  ['Sedas', 13],
  ['Piteiras', 2],
  ['Isqueiros', 3],
  ['Acessórios', 4],
  ['Tattoo Supply', 4],
  ['Vinhos', 2],
  ['Presentes', 2],
  ['Atacado', 4],
].map(([nome, produtos], i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  nome: nome as string,
  ordem: i + 1,
  produtos: produtos as number,
}))

/** Stub de lojaLojas() (public.loja_lojas). */
export async function lojaLojas(): Promise<Retorno<'loja_lojas'>> {
  return LOJAS_EXEMPLO.map((l) => ({ ...l }))
}

/** Stub de lojaCategorias({ p_loja }) (public.loja_categorias). */
export async function lojaCategorias(_args?: Args<'loja_categorias'>): Promise<Retorno<'loja_categorias'>> {
  return CATEGORIAS_EXEMPLO.map((c) => ({ ...c }))
}
