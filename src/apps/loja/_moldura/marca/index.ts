// promover: stickers da marca para src/ui/loja/assets (pdv-design). Vieram de smokehouse-ecommerce/assets/web.
// O logo vem de src/ui/loja (logoBranco). Usados na E01 e na E02 e, depois, nos círculos de categoria da E03, no menu da E07 e nos guias da E14.
import asterisco from './asterisco.webp'
import bloco from './bloco.webp'
import bolsa from './bolsa.webp'
import charuto from './charuto.webp'
import cinzeiro from './cinzeiro.webp'
import coroa from './coroa.webp'
import etiqueta from './etiqueta.webp'
import folha from './folha.webp'
import fumaca from './fumaca.webp'
import grafite from './grafite.webp'
import narguile from './narguile.webp'
import nuvem from './nuvem.webp'
import pinca from './pinca.webp'
import seda from './seda.webp'
import smiley from './smiley.webp'
import trevo from './trevo.webp'
import zippo from './zippo.webp'

export const STICKERS = {
  asterisco,
  bloco,
  bolsa,
  charuto,
  cinzeiro,
  coroa,
  etiqueta,
  folha,
  fumaca,
  grafite,
  narguile,
  nuvem,
  pinca,
  seda,
  smiley,
  trevo,
  zippo,
} as const

export type NomeSticker = keyof typeof STICKERS

/** Sticker de cada categoria (círculos da E03 e menu de categorias da E07), pelo slug; as outras usam o bloco. */
const STICKER_CATEGORIA: Record<string, NomeSticker> = {
  sedas: 'seda',
  isqueiros: 'zippo',
  'tattoo-supply': 'coroa',
  acessorios: 'grafite',
  presentes: 'trevo',
  atacado: 'etiqueta',
  piteiras: 'charuto',
  narguile: 'narguile',
  vinhos: 'smiley',
}

export const stickerDaCategoria = (slug: string): NomeSticker => STICKER_CATEGORIA[slug] ?? 'bloco'
