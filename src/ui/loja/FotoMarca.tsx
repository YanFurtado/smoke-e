import { cx } from '../cx'

/** Cores de cada marca [escura, clara], do protótipo do e-commerce (telas/_dados.py). */
export const CORES_MARCA: Record<string, [string, string]> = {
  ZOMO: ['#1b1d1a', '#34925e'],
  ALEDA: ['#7d1022', '#c8243b'],
  PAPELITO: ['#4a3216', '#a8742d'],
  'BEM BOLADO': ['#174a2e', '#34925e'],
  OCB: ['#1b1d1a', '#55584f'],
  SMOKING: ['#13305c', '#3d6cc2'],
  LION: ['#5a1840', '#b6407f'],
  RAW: ['#5d4220', '#c7964b'],
  'PURE HEMP': ['#2e4a17', '#76a23a'],
  CLIPPER: ['#1b1d1a', '#e5383b'],
  ZIPPO: ['#2a2b28', '#8d8f87'],
  SQUADAFUM: ['#0f3a40', '#2aa3b5'],
  TATTOO: ['#0e0f0d', '#34925e'],
  VINHO: ['#3d0f1d', '#8a2340'],
  GIFT: ['#5c4a18', '#ffbe00'],
  INCENSO: ['#5a2f12', '#d07a2b'],
}
const PADRAO: [string, string] = ['#1b1d1a', '#3d403b']

export interface FotoMarcaProps {
  /** Nome que aparece em pincel (ex.: "Zomo", "Lion Rolling Circus"). */
  marca: string
  /** [escura, clara]. Padrão: CORES_MARCA pela marca em maiúsculas, ou cinza. */
  cores?: [string, string]
  className?: string
}

/** Enquanto não há foto: bloco na cor da marca com o nome em pincel (duas faixas de cor, sem gradiente). */
export function FotoMarca({ marca, cores, className }: FotoMarcaProps) {
  const [escura, clara] = cores ?? CORES_MARCA[marca.toUpperCase()] ?? PADRAO
  return (
    <div aria-hidden className={cx('@container relative grid place-items-center overflow-hidden', className)} style={{ backgroundColor: clara }}>
      <div className="absolute inset-x-0 bottom-0 h-[45%]" style={{ backgroundColor: escura, opacity: 0.55 }} />
      <span className="relative px-3 text-center font-pincel text-[length:min(15cqw,38px)] leading-[0.95] text-white uppercase">{marca}</span>
    </div>
  )
}
