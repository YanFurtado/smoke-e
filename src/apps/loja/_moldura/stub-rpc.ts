/*
  Stub das RPCs públicas da loja que a moldura lê (ECO-01, 0900_loja.sql do pdv-banco, já no banco):
    public.loja_lojas()                  lojas com endereço, WhatsApp, horários, prazo, aberta agora, Pix e 3 por 2
    public.loja_categorias(p_loja text)  categorias visíveis no site com a contagem de produtos
  Mesmas assinaturas e tipos de src/lib/supabase/tipos.ts. Os wrappers tipados de src/lib/rpc/ ainda não
  existem; na junção, o orquestrador troca este arquivo por eles (dados.ts não muda).
  Valores: os mesmos do banco (0100_empresa_acesso.sql e 0900_loja.sql) e as categorias do site de hoje.
*/
import type { Database } from '@/lib/supabase/tipos'

type Funcoes = Database['public']['Functions']
export type LinhaLojaLojas = Funcoes['loja_lojas']['Returns'][number]
export type LinhaLojaCategorias = Funcoes['loja_categorias']['Returns'][number]

const LOJAS: LinhaLojaLojas[] = [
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
  },
]

// CATS de smokehouse-ecommerce/src/app.js e a contagem de produtos de lá
const CATEGORIAS: Array<[string, number]> = [
  ['Sedas', 13],
  ['Piteiras', 2],
  ['Isqueiros', 3],
  ['Acessórios', 4],
  ['Tattoo Supply', 4],
  ['Vinhos', 2],
  ['Presentes', 2],
  ['Atacado', 4],
]

/** Stub de public.loja_lojas(). */
export async function lojaLojas(): Promise<LinhaLojaLojas[]> {
  return LOJAS.map((l) => ({ ...l }))
}

/** Stub de public.loja_categorias(p_loja). */
export async function lojaCategorias(p_loja?: string): Promise<LinhaLojaCategorias[]> {
  const prefixo = (p_loja ?? 'x').toLowerCase()
  return CATEGORIAS.map(([nome, produtos], i) => ({
    id: `00000000-0000-4000-8000-${prefixo === 'pnz' ? '1' : '2'}${String(i + 1).padStart(11, '0')}`,
    nome,
    ordem: i + 1,
    produtos,
  }))
}
