import type { ReactNode } from 'react'
import { cx } from '../cx'

export interface TituloPincelProps {
  /** Use <em> para a palavra em verde: <TituloPincel>Mais <em>vendidos</em></TituloPincel>. */
  children: ReactNode
  como?: 'h1' | 'h2' | 'h3' | 'p'
  /** pagina 40 (32 no celular) · secao 34 (28) · folha 26 */
  tamanho?: 'pagina' | 'secao' | 'folha'
  /** Sobre fundo preto. */
  claro?: boolean
  className?: string
}

const TAMANHOS = {
  pagina: 'text-[32px] tablet:text-[40px]',
  secao: 'text-[28px] tablet:text-[34px]',
  folha: 'text-[26px]',
}

/** Título com a fonte pincelada da marca (SH Brush), em caixa alta como no site. */
export function TituloPincel({ children, como: Tag = 'h2', tamanho = 'secao', claro, className }: TituloPincelProps) {
  return (
    <Tag
      className={cx(
        'font-pincel font-normal uppercase leading-none tracking-[0.01em] [&_em]:not-italic [&_em]:text-loja-verde',
        TAMANHOS[tamanho],
        claro ? 'text-white' : 'text-loja-texto',
        className,
      )}
    >
      {children}
    </Tag>
  )
}
