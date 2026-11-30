import { useId, type ReactNode, type RefObject } from 'react'
import { cx } from './cx'
import { Icone } from './Icone'
import { Sobreposicao } from './Sobreposicao'
import { Tecla } from './Tecla'

export interface JanelaProps {
  aberta: boolean
  titulo: string
  /** Chamado no Esc, no botão Fechar e (se fecharNoVeu) ao tocar fora. Deve fechar e voltar. */
  aoFechar: () => void
  children: ReactNode
  /** Botões do rodapé, da esquerda para a direita (o principal por último). No celular ocupam a largura. */
  rodape?: ReactNode
  /** Largura no tablet e computador, em px. Padrão 480. */
  largura?: number
  /** Esc fecha e o botão Fechar com a tecla Esc aparece. Padrão: true. */
  fecharComEsc?: boolean
  /** Tocar fora fecha. Padrão: false (no caixa, um toque errado não pode perder o que foi digitado). */
  fecharNoVeu?: boolean
  /** Elemento que recebe o foco ao abrir. Padrão: o que tiver data-autofoco, ou o primeiro focável. */
  focoInicial?: RefObject<HTMLElement | null>
  /** Classe do miolo (conteúdo). */
  className?: string
}

/**
 * Janela no padrão do PDV: título 17, Fechar com a tecla Esc, conteúdo e botões no rodapé.
 * Tablet e computador: centralizada, raio 16, sombra. Celular: folha que sobe de baixo, largura total.
 * Abre uma camada de teclado: com ela aberta, só os atalhos de dentro dela respondem.
 */
export function Janela({ aberta, ...props }: JanelaProps) {
  if (!aberta) return null
  return <JanelaAberta {...props} />
}

function JanelaAberta({
  titulo,
  aoFechar,
  children,
  rodape,
  largura = 480,
  fecharComEsc = true,
  fecharNoVeu = false,
  focoInicial,
  className,
}: Omit<JanelaProps, 'aberta'>) {
  const idTitulo = useId()
  return (
    <Sobreposicao
      aoFechar={aoFechar}
      fecharComEsc={fecharComEsc}
      fecharNoVeu={fecharNoVeu}
      posicao="responsiva"
      rotuloId={idTitulo}
      focoInicial={focoInicial}
      largura={largura}
    >
      <CabecalhoJanela id={idTitulo} titulo={titulo} aoFechar={fecharComEsc ? aoFechar : undefined} />
      <div className={cx('min-h-0 flex-1 overflow-y-auto px-6 py-5', className)}>{children}</div>
      {rodape && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-linha px-6 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] max-tablet:[&>*]:flex-1">
          {rodape}
        </footer>
      )}
    </Sobreposicao>
  )
}

/** Cabeçalho comum: título e Fechar (×  Esc). Usado também pela folha de baixo. */
export function CabecalhoJanela({ id, titulo, aoFechar }: { id?: string; titulo: ReactNode; aoFechar?: () => void }) {
  return (
    <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-linha py-2 pl-6 pr-4">
      <h2 id={id} className="min-w-0 truncate text-janela font-medium">
        {titulo}
      </h2>
      {aoFechar && (
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          aria-keyshortcuts="Escape"
          data-fechar
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-controle px-2 text-apagado transition-colors duration-150 ease-padrao hover:bg-campo hover:text-tinta computador:h-8"
        >
          <Icone nome="fechar" />
          <Tecla aria-hidden>Esc</Tecla>
        </button>
      )}
    </header>
  )
}
