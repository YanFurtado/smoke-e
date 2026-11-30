import { cx } from './cx'
import { Tecla } from './Tecla'

export interface TeclaRodape {
  tecla: string
  rotulo: string
  /** Clique ou toque (o atalho de teclado é registrado à parte com useTeclas). */
  aoAcionar?: () => void
  desativada?: boolean
}

export interface RodapeTeclasProps {
  teclas: TeclaRodape[]
  /** Situação do servidor à direita. Padrão: conectado. */
  servidor?: boolean
  /** Troca o texto da situação. */
  textoServidor?: string
  className?: string
}

/**
 * Rodapé de teclas. Computador: tecla e rótulo, 40 de altura. Tablet: as teclas viram botões de toque
 * de 40 com a tecla ao lado. Celular: não aparece (use BarraCelular).
 */
export function RodapeTeclas({ teclas, servidor = true, textoServidor, className }: RodapeTeclasProps) {
  const texto = textoServidor ?? (servidor ? 'Servidor conectado' : 'Sem conexão com o servidor')
  return (
    <footer
      className={cx(
        'hidden h-14 shrink-0 items-center gap-4 border-t border-linha bg-faixa px-5 tablet:flex computador:h-10 computador:px-6',
        className,
      )}
    >
      <ul aria-label="Teclas" className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] computador:gap-5">
        {teclas.map((t) => (
          <li key={t.tecla} className="shrink-0">
            <button
              type="button"
              onClick={t.aoAcionar}
              disabled={t.desativada}
              aria-keyshortcuts={t.tecla}
              className={cx(
                'inline-flex h-10 items-center gap-2 rounded-controle border border-linha bg-cartao px-2.5 text-celula font-medium text-tinta',
                'transition-colors duration-150 ease-padrao hover:bg-campo disabled:opacity-45',
                'computador:h-7 computador:gap-1.5 computador:border-transparent computador:bg-transparent computador:px-1 computador:text-meta computador:font-normal computador:text-secundario',
                'computador:hover:bg-faixa computador:hover:text-tinta',
              )}
            >
              <Tecla aria-hidden>{t.tecla}</Tecla>
              {t.rotulo}
            </button>
          </li>
        ))}
      </ul>
      <div role="status" className="flex shrink-0 items-center gap-2 text-meta text-secundario">
        <span aria-hidden className={cx('size-2 rounded-full', servidor ? 'bg-positivo' : 'bg-erro')} />
        {texto}
      </div>
    </footer>
  )
}
