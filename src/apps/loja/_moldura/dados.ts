/*
  Dados públicos da loja no formato das telas: lojas (E02, topo, rodapé) e categorias (topo, E07).
  Lê lojaLojas() e lojaCategorias() (src/lib/rpc/loja.ts; hoje pelo stub-rpc.ts, com a mesma assinatura)
  e completa o que o banco ainda não devolve. Pedido ao pdv-banco (via orquestrador): acrescentar em
  loja_lojas() a nota e as avaliações do Google, a descrição curta da vitrine, o link do mapa e o CNPJ
  (público: a loja virtual tem de mostrar o CNPJ, Decreto 7.962/2013), para tirar o COMPLEMENTO daqui.
*/
import type { Retorno } from '@/lib/rpc/_base'
import { slugDe } from './slug'
import { lojaCategorias, lojaLojas } from './stub-rpc'

type LinhaLojaLojas = Retorno<'loja_lojas'>[number]

export type Sigla = 'pnz' | 'lem'

/** Ordem das lojas na escolha (E02), como no site de hoje. */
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
  /** Desconto do Pix em % (loja_config). */
  descontoPixPct: number
  /** Leve 3, pague 2 em sedas ligado na loja. */
  promo3por2: boolean
  /** Dados da loja ainda não confirmados pelo cliente (endereço, horário, bairros). */
  provisorio: boolean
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

// O que loja_lojas() ainda não traz (Google Maps em 06/11/2026, smokehouse-ecommerce/src/app.js)
const COMPLEMENTO: Record<Sigla, Pick<LojaPublica, 'notaValor' | 'avaliacoes' | 'descricao' | 'mapa' | 'cnpj'>> = {
  pnz: {
    notaValor: 4.6,
    avaliacoes: 88,
    descricao: '13 anos no Centro · entrega em 20 a 60 min',
    mapa: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House&query_place_id=ChIJywkeWURwcwcRpd-Y7FuCcsg',
    cnpj: null,
  },
  lem: {
    notaValor: 5,
    avaliacoes: 58,
    descricao: 'Tabacaria, vinhos e Tattoo Supply · retirada na loja',
    mapa: 'https://www.google.com/maps/search/?api=1&query=Tabacaria%20Smoke%20House%20Lem&query_place_id=ChIJvbZQ37l3SpMRnX-nYZvazKI',
    cnpj: null,
  },
}

const HORARIO_PADRAO: HorarioLoja = { semana: [8, 23], domingo: [10, 22] }

function faixaHoras(v: unknown): [number, number] | null {
  return Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && n >= 0 && n <= 24) && v[0] < v[1]
    ? [v[0], v[1]]
    : null
}

function lerHorario(json: unknown): HorarioLoja {
  const h = (json ?? {}) as { semana?: unknown; domingo?: unknown }
  return { semana: faixaHoras(h.semana) ?? HORARIO_PADRAO.semana, domingo: faixaHoras(h.domingo) ?? HORARIO_PADRAO.domingo }
}

/** '5587988257595' → '(87) 98825-7595' */
export function rotuloWhatsapp(digitos: string): string {
  const d = digitos.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return digitos
}

function cep(c: string | null): string {
  const d = (c ?? '').replace(/\D/g, '')
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : (c ?? '')
}

export function paraLojaPublica(l: LinhaLojaLojas): LojaPublica | null {
  const sigla = l.codigo.toLowerCase()
  if (!ehSigla(sigla)) return null
  const extra = COMPLEMENTO[sigla]
  const rua = [l.endereco, l.numero].filter(Boolean).join(', ')
  const comBairro = l.bairro ? `${rua} · ${l.bairro}` : rua
  return {
    sigla,
    codigo: l.codigo,
    cidade: l.cidade,
    uf: l.uf,
    nome: `${l.cidade} · ${l.uf}`,
    endereco: [rua, l.bairro, `${l.cidade}-${l.uf}`, cep(l.cep)].filter(Boolean).join(' · '),
    enderecoCurto: comBairro.length <= 34 ? comBairro : rua,
    whatsapp: l.whatsapp.replace(/\D/g, ''),
    whatsappRotulo: rotuloWhatsapp(l.whatsapp),
    horario: lerHorario(l.horarios),
    nota: extra.notaValor.toFixed(1).replace('.', ','),
    prazoEntrega: l.eta || 'a combinar com a loja',
    descontoPixPct: Number(l.desconto_pix_pct) || 0,
    promo3por2: !!l.promo_3por2,
    provisorio: !!l.provisorio,
    ...extra,
  }
}

/** Lojas que vendem no site, na ordem da E02. */
export async function vitrineLojas(): Promise<LojaPublica[]> {
  const linhas = await lojaLojas()
  const lojas = linhas.map(paraLojaPublica).filter((l): l is LojaPublica => !!l)
  return SIGLAS.flatMap((s) => lojas.filter((l) => l.sigla === s))
}

/** Categorias visíveis no site da loja, na ordem do banco. */
export async function vitrineCategorias(sigla: Sigla): Promise<CategoriaVitrine[]> {
  const linhas = await lojaCategorias({ p_loja: sigla.toUpperCase() })
  return linhas
    .map((c) => ({ id: c.id, nome: c.nome, slug: slugDe(c.nome), ordem: c.ordem, quantidade: Number(c.produtos) }))
    .sort((a, b) => a.ordem - b.ordem)
}
