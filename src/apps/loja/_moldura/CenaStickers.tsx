// promover: fundo de stickers das telas pretas da loja (E01, E02; serve para a C01 e a O01).
import type { CSSProperties } from 'react'
import { STICKERS, type NomeSticker } from './marca'

export interface PosicaoSticker {
  nome: NomeSticker
  /** Posição e largura no quadro do FigCraft (x e y viram %, a largura fica em px). */
  x: number
  y: number
  largura: number
}

export function CenaStickers({ quadro, stickers }: { quadro: [number, number]; stickers: PosicaoSticker[] }) {
  const [w, h] = quadro
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {stickers.map((s, i) => {
        const estilo: CSSProperties = {
          left: `${(s.x / w) * 100}%`,
          top: `${(s.y / h) * 100}%`,
          width: s.largura,
          animationDelay: `${-i * 1.7}s`,
        }
        return (
          <img
            key={`${s.nome}-${i}`}
            src={STICKERS[s.nome]}
            alt=""
            className="loja-flutua absolute h-auto max-w-none drop-shadow-[0_6px_10px_rgb(0_0_0/0.45)]"
            style={estilo}
          />
        )
      })}
    </div>
  )
}
