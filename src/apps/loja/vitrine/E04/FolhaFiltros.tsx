// promover: variante lateral da FolhaDeBaixoLoja (src/ui/loja). Nas prévias da E05, o tablet abre os filtros numa gaveta
// à direita (440 de largura, altura toda) e o celular numa tela cheia; a folha de baixo do DS só faz a folha de baixo.
/*
  Folha dos filtros (celular e tablet): mesma cara da FolhaDeBaixoLoja (título pincelado, "Limpar tudo", X e o botão
  fixo "Ver N produtos"), mas tela cheia no celular e gaveta à direita no tablet. Esc e o toque no véu fecham; o
  foco fica preso dentro e volta ao botão "Filtrar" ao fechar (Sobreposicao).
*/
import { useId, type ReactNode } from 'react'
import { Icone } from '@/ui/Icone'
import { TituloPincel } from '@/ui/loja'
import { Sobreposicao } from '@/ui/Sobreposicao'

export interface FolhaFiltrosProps {
  aberta: boolean
  aoFechar: () => void
  titulo: string
  acaoTopo?: ReactNode
  rodape?: ReactNode
  children: ReactNode
}

export function FolhaFiltros({ aberta, ...props }: FolhaFiltrosProps) {
  if (!aberta) return null
  return <Aberta {...props} />
}

function Aberta({ aoFechar, titulo, acaoTopo, rodape, children }: Omit<FolhaFiltrosProps, 'aberta'>) {
  const id = useId()
  return (
    <Sobreposicao
      aoFechar={aoFechar}
      fecharNoVeu
      posicao="baixo"
      rotuloId={id}
      semPuxador
      classeVeu="bg-loja-veu tablet:justify-end"
      classePainel="bg-loja-cartao text-loja-texto h-dvh max-h-dvh! rounded-none! tablet:w-[440px] tablet:max-w-[440px]! tablet:animate-none"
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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
      {rodape && (
        <footer className="flex shrink-0 gap-2 border-t border-loja-linha px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] [&>*]:flex-1">{rodape}</footer>
      )}
    </Sobreposicao>
  )
}
