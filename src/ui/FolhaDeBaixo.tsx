import { useId, type ReactNode, type RefObject } from 'react'
import { cx } from './cx'
import { CabecalhoJanela } from './Janela'
import { Sobreposicao } from './Sobreposicao'

export interface FolhaDeBaixoProps {
  aberta: boolean
  aoFechar: () => void
  titulo?: string
  children: ReactNode
  /** Botões fixos embaixo (ocupam a largura). */
  rodape?: ReactNode
  /** Tocar fora fecha. Padrão: true. */
  fecharNoVeu?: boolean
  focoInicial?: RefObject<HTMLElement | null>
  className?: string
}

/**
 * Folha que sobe de baixo (celular): menu ☰, filtros, escolha rápida. Largura total no celular,
 * até 560 no tablet e computador. Esc e o toque fora fecham.
 */
export function FolhaDeBaixo({ aberta, ...props }: FolhaDeBaixoProps) {
  if (!aberta) return null
  return <FolhaAberta {...props} />
}

function FolhaAberta({ aoFechar, titulo, children, rodape, fecharNoVeu = true, focoInicial, className }: Omit<FolhaDeBaixoProps, 'aberta'>) {
  const id = useId()
  return (
    <Sobreposicao
      aoFechar={aoFechar}
      fecharNoVeu={fecharNoVeu}
      posicao="baixo"
      rotuloId={titulo ? id : undefined}
      rotulo={titulo ? undefined : 'Menu'}
      focoInicial={focoInicial}
    >
      {titulo && <CabecalhoJanela id={id} titulo={titulo} aoFechar={aoFechar} />}
      <div className={cx('min-h-0 flex-1 overflow-y-auto px-4 py-4', className)}>{children}</div>
      {rodape && (
        <footer className="flex shrink-0 gap-2 border-t border-linha px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] [&>*]:flex-1">{rodape}</footer>
      )}
    </Sobreposicao>
  )
}
