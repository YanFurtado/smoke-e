import { useId, type ReactNode, type RefObject } from 'react'
import { cx } from '../cx'
import { Icone } from '../Icone'
import { Sobreposicao } from '../Sobreposicao'
import { TituloPincel } from './TituloPincel'

export interface FolhaDeBaixoLojaProps {
  aberta: boolean
  aoFechar: () => void
  /** Título em pincel (ex.: "Filtros"). */
  titulo: string
  children: ReactNode
  /** Ação ao lado do X (ex.: <BotaoLoja variante="texto">Limpar tudo</BotaoLoja>). */
  acaoTopo?: ReactNode
  /** Botão fixo embaixo (ex.: "Ver 3 produtos"). */
  rodape?: ReactNode
  focoInicial?: RefObject<HTMLElement | null>
  className?: string
}

/** Folha de baixo da Loja (filtros, menu de categorias, carrinho no celular). Esc e o toque fora fecham. */
export function FolhaDeBaixoLoja({ aberta, ...props }: FolhaDeBaixoLojaProps) {
  if (!aberta) return null
  return <FolhaAberta {...props} />
}

function FolhaAberta({ aoFechar, titulo, children, acaoTopo, rodape, focoInicial, className }: Omit<FolhaDeBaixoLojaProps, 'aberta'>) {
  const id = useId()
  return (
    <Sobreposicao
      aoFechar={aoFechar}
      fecharNoVeu
      posicao="baixo"
      rotuloId={id}
      focoInicial={focoInicial}
      classeVeu="bg-loja-veu"
      classePainel="bg-loja-cartao text-loja-texto"
    >
      <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-loja-linha py-2 pl-4 pr-3">
        <span id={id}>
          <TituloPincel como="h2" tamanho="folha">
            {titulo}
          </TituloPincel>
        </span>
        <div className="flex items-center gap-3">
          {acaoTopo}
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            data-fechar
            className="inline-flex size-10 items-center justify-center rounded-full bg-loja-campo text-loja-texto transition-colors duration-150 ease-padrao hover:bg-loja-linha"
          >
            <Icone nome="fechar" tamanho={18} />
          </button>
        </div>
      </header>
      <div className={cx('min-h-0 flex-1 overflow-y-auto px-4 py-4', className)}>{children}</div>
      {rodape && (
        <footer className="flex shrink-0 gap-2 border-t border-loja-linha px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] [&>*]:flex-1">{rodape}</footer>
      )}
    </Sobreposicao>
  )
}
