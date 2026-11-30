import { cx } from '../cx'
import { numero } from '../formato'
import { Icone } from '../Icone'

export interface ChipFiltroProps {
  rotulo: string
  contagem?: number
  ativo: boolean
  aoAlternar: () => void
  /** Sem produtos para este filtro (contagem 0): fica apagado e não clica. */
  desativado?: boolean
  className?: string
}

/** Chip de filtro da vitrine (marca, preço, tamanho). Liga e desliga; ativo em preto com o visto amarelo. 40 de altura. */
export function ChipFiltro({ rotulo, contagem, ativo, aoAlternar, desativado, className }: ChipFiltroProps) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      disabled={desativado}
      onClick={aoAlternar}
      className={cx(
        'inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-4 text-sm transition-colors duration-150 ease-padrao',
        'disabled:cursor-not-allowed disabled:border-loja-linha disabled:text-loja-apagado/60',
        ativo ? 'border-loja-preto bg-loja-preto font-semibold text-white' : 'border-loja-linha bg-loja-cartao text-loja-texto hover:border-loja-linha-forte',
        className,
      )}
    >
      {ativo && <Icone nome="ok" tamanho={16} className="text-loja-amarelo" />}
      {rotulo}
      {contagem != null && <span className={cx('text-xs tabular-nums', ativo ? 'text-white/70' : 'text-loja-apagado')}>{numero(contagem)}</span>}
    </button>
  )
}
