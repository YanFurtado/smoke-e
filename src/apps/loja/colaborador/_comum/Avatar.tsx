/*
  Círculo com a inicial do colaborador. A cor vem de `colaboradores.cor`: vazio = verde da marca, "y" = amarelo,
  "p" = vermelho (os três do protótipo) ou um hex (#rrggbb) que os donos escolherem.
*/
import type { CSSProperties } from 'react'
import { cx } from '@/ui'

interface Aparencia {
  className?: string
  style?: CSSProperties
}

function luminosidade(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function aparenciaDaCor(cor?: string | null): Aparencia {
  const c = (cor ?? '').trim().toLowerCase()
  if (c === 'y') return { className: 'bg-loja-amarelo text-loja-preto' }
  if (c === 'p') return { className: 'bg-loja-erro text-white' }
  if (/^#[0-9a-f]{6}$/.test(c)) return { style: { backgroundColor: c, color: luminosidade(c) > 0.4 ? '#0e0f0d' : '#ffffff' } }
  return { className: 'bg-loja-verde text-white' }
}

export interface AvatarProps {
  nome: string
  cor?: string | null
  /** Lado em px. Padrão 40. */
  tamanho?: number
  className?: string
}

export function Avatar({ nome, cor, tamanho = 40, className }: AvatarProps) {
  const a = aparenciaDaCor(cor)
  return (
    <span
      aria-hidden="true"
      className={cx('grid shrink-0 place-items-center rounded-full font-bold leading-none', a.className, className)}
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.4), ...a.style }}
    >
      {nome.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
