import { cx } from './cx'
import { reais } from './formato'

export interface BlocoTotalProps {
  total: number
  /** Quantidade de itens. */
  itens: number
  rotulo?: string
  className?: string
}

/** Qtde itens e o TOTAL grande: 72 no computador, 52 no tablet, 28 no celular. */
export function BlocoTotal({ total, itens, rotulo = 'Total', className }: BlocoTotalProps) {
  return (
    <div className={cx('flex flex-col', className)}>
      <div className="flex items-center justify-between border-b border-linha pb-3 text-celula">
        <span className="text-secundario">Qtde itens</span>
        <span className="font-mono text-tinta">{itens}</span>
      </div>
      <span className="mt-4 text-celula text-secundario">{rotulo}</span>
      <output className="numeros mt-1 block text-right text-total-celular font-medium tracking-tight text-tinta tablet:text-total-tablet computador:text-total">
        {reais(total)}
      </output>
    </div>
  )
}
