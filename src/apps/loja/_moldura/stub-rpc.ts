/*
  Stub tipado das leituras públicas da vitrine (ECO-01, faixa 0900 do pdv-banco).

  O site é público (anon) e o anon não lê tabela nenhuma (0001_base: grants). As duas leituras abaixo
  precisam virar RPCs 'publico' no banco. Pedido ao pdv-banco (via orquestrador):

    public.vitrine_lojas()
      returns table (sigla text, codigo text, cidade text, uf text, nome text, endereco text,
                     endereco_curto text, whatsapp text, horario jsonb, nota_google numeric,
                     avaliacoes_google integer, prazo_entrega text, descricao text, mapa_url text, cnpj text)
      -- só lojas ativas que vendem no site; horario = {"semana":[8,23],"domingo":[10,22]} (24 = meia-noite)
      -- faltam colunas em public.lojas (ou uma tabela lojas_site): horário, nota e avaliações do Google,
      -- prazo de entrega, descrição curta da vitrine e link do mapa

    public.vitrine_categorias(p_loja text)   -- p_loja = sigla ('pnz' | 'lem')
      returns table (id uuid, nome text, slug text, ordem smallint, quantidade integer)
      -- categorias ativas com visivel_site, na ordem; quantidade = produtos ativos visíveis no site

  Dados copiados de smokehouse-ecommerce/src/app.js (STORES e CATS, conferidos no Google Maps em 06/11/2026).
  Na junção, o orquestrador troca este arquivo pelos wrappers de src/lib/rpc/ com a mesma assinatura.
*/

export type Sigla = 'pnz' | 'lem'

/** Ordem das lojas na escolha (E02), como no protótipo. */
export const SIGLAS: readonly Sigla[] = ['lem', 'pnz']

export function ehSigla(valor: unknown): valor is Sigla {
  return valor === 'pnz' || valor === 'lem'
}

/** Horas inteiras do horário de funcionamento. 24 = meia-noite (fecha às 00h). */
export interface HorarioLoja {
  semana: [number, number]
  domingo: [number, number]
}

export interface LojaPublica {
  sigla: Sigla
  /** Sigla em maiúsculas, como sai na tela: 'PNZ'. */
  codigo: string
  cidade: string
  uf: string
  /** 'Petrolina · PE' */
  nome: string
  /** Endereço completo (rodapé, páginas). */
  endereco: string
  /** Endereço curto do cartão da E02. */
  enderecoCurto: string
  /** Só dígitos, com 55 e DDD: '5587988257595'. */
  whatsapp: string
  whatsappRotulo: string
  horario: HorarioLoja
  /** Nota do Google já formatada: '4,6'. */
  nota: string
  notaValor: number
  avaliacoes: number
  prazoEntrega: string
  /** Uma linha sobre a loja, no cartão da E02. */
  descricao: string
  mapa: string
  cnpj: string | null
}

export interface CategoriaVitrine {
  id: string
  nome: string
  /** Pedaço da URL: /loja/<sigla>/categoria/<slug> */
  slug: string
  ordem: number
  /** Produtos visíveis no site (E07 mostra "13 produtos"). */
  quantidade: number
}

const LOJAS: Record<Sigla, LojaPublica> = {
  pnz: {
    sigla: 'pnz',
    codigo: 'PNZ',
    cidade: 'Petrolina',
    uf: 'PE',
    nome: 'Petrolina · PE',
    endereco: 'R. Joaquim Nabuco, 78 · Centro · Petrolina-PE · 56302-140',
    enderecoCurto: 'R. Joaquim Nabuco, 78 · Centro',
    whatsapp: '5587988257595',
    whatsappRotulo: '(87) 98825-7595',
    horario: { semana: [8, 23], domingo: [10, 22] },
    nota: '4,6',
    notaValor: 4.6,
    avaliacoes: 88,
    prazoEntrega: '20 a 60 min',
    descricao: '13 anos no Centro · entrega em 20 a 60 min',
    mapa: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House&query_place_id=ChIJywkeWURwcwcRpd-Y7FuCcsg',
    cnpj: null,
  },
  lem: {
    sigla: 'lem',
    codigo: 'LEM',
    cidade: 'Luís Eduardo Magalhães',
    uf: 'BA',
    nome: 'Luís Eduardo Magalhães · BA',
    endereco:
      "Av. Juscelino Kubitschek, 2063 · Lot. Mimoso D'Oeste I · Luís Eduardo Magalhães-BA · 47850-013 · ao lado da Clínica Minotto",
    enderecoCurto: 'Av. Juscelino Kubitschek, 2063',
    whatsapp: '5577999879210',
    whatsappRotulo: '(77) 99987-9210',
    horario: { semana: [8, 24], domingo: [10, 22] },
    nota: '5,0',
    notaValor: 5,
    avaliacoes: 58,
    prazoEntrega: 'no mesmo dia',
    descricao: 'Tabacaria, vinhos e Tattoo Supply · retirada na loja',
    mapa: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House%20Lem&query_place_id=ChIJvbZQ37l3SpMRnX-nYZvazKI',
    cnpj: null,
  },
}

// CATS de app.js; quantidade = produtos de P em cada categoria (iguais nas duas lojas no protótipo)
const CATEGORIAS: Array<[string, string, number]> = [
  ['Sedas', 'sedas', 13],
  ['Piteiras', 'piteiras', 2],
  ['Isqueiros', 'isqueiros', 3],
  ['Acessórios', 'acessorios', 4],
  ['Tattoo Supply', 'tattoo-supply', 4],
  ['Vinhos', 'vinhos', 2],
  ['Presentes', 'presentes', 2],
  ['Atacado', 'atacado', 4],
]

/** Stub de public.vitrine_lojas(). */
export async function vitrineLojas(): Promise<LojaPublica[]> {
  return SIGLAS.map((s) => LOJAS[s])
}

/** Stub de public.vitrine_categorias(p_loja). */
export async function vitrineCategorias(sigla: Sigla): Promise<CategoriaVitrine[]> {
  return CATEGORIAS.map(([nome, slug, quantidade], i) => ({
    id: `${sigla}-${slug}`,
    nome,
    slug,
    ordem: i + 1,
    quantidade,
  }))
}
