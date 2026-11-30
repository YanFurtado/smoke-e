import type { ReactNode } from 'react'
import { cx } from '../cx'

export interface TituloPincelProps {
  /** Use <em> para a palavra em verde: <TituloPincel>Mais <em>vendidos</em></TituloPincel>. */
  children: ReactNode
  como?: 'h1' | 'h2' | 'h3' | 'p'
  /**
   * Tamanhos do FigCraft do e-commerce (celular / tablet / computador):
   * pagina 34 / 46 / 52 (páginas de texto, E13 e E14) · categoria 36 / 44 / 44 (E04, checkout)
   * secao 30 / 40 / 40 (prateleiras) · folha 28 / 26 / 26 (filtros e folhas de baixo)
   */
  tamanho?: 'pagina' | 'categoria' | 'secao' | 'folha'
  /** Sobre fundo preto. */
  claro?: boolean
  className?: string
}

const TAMANHOS = {
  pagina: 'text-[34px] tablet:text-[46px] computador:text-[52px]',
  categoria: 'text-[36px] tablet:text-[44px]',
  secao: 'text-[30px] tablet:text-[40px]',
  folha: 'text-[28px] tablet:text-[26px]',
}

/** Título com a fonte pincelada da marca (SH Brush), em caixa alta como no site. */
export function TituloPincel({ children, como: Tag = 'h2', tamanho = 'secao', claro, className }: TituloPincelProps) {
  return (
    <Tag
      className={cx(
        'font-pincel font-normal uppercase leading-[1.1] tracking-[0.01em] [&_em]:not-italic [&_em]:text-loja-verde',
        TAMANHOS[tamanho],
        claro ? 'text-white' : 'text-loja-texto',
        className,
      )}
    >
      {children}
    </Tag>
  )
}
