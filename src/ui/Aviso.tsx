import type { ReactNode } from 'react'
import { cx } from './cx'
import { Icone, type NomeIcone } from './Icone'

export type TomAviso = 'aviso' | 'erro' | 'info' | 'positivo'

export interface AvisoProps {
  tom?: TomAviso
  titulo: ReactNode
  /** Texto de apoio, 13 secundário. */
  children?: ReactNode
  /** Botão à direita (use <Botao tamanho="compacto">). */
  acao?: ReactNode
  className?: string
}

const TONS: Record<TomAviso, { borda: string; faixa: string; cor: string; icone: NomeIcone }> = {
  aviso: { borda: 'border-aviso/35', faixa: 'bg-aviso', cor: 'text-aviso', icone: 'aviso' },
  erro: { borda: 'border-erro/35', faixa: 'bg-erro', cor: 'text-erro', icone: 'aviso' },
  info: { borda: 'border-pergunta/35', faixa: 'bg-pergunta', cor: 'text-pergunta', icone: 'dica' },
  positivo: { borda: 'border-positivo/35', faixa: 'bg-positivo', cor: 'text-positivo', icone: 'sucesso' },
}

/** Aviso com faixa lateral de 3 px na cor do sentido. Ex.: "Sem estoque na frente de loja". */
export function Aviso({ tom = 'aviso', titulo, children, acao, className }: AvisoProps) {
  const t = TONS[tom]
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className={cx('relative flex items-start gap-3 overflow-hidden rounded-controle border bg-cartao py-3 pl-4 pr-4', t.borda, className)}
    >
      <span aria-hidden className={cx('absolute inset-y-0 left-0 w-[3px]', t.faixa)} />
      <Icone nome={t.icone} className={cx('mt-0.5', t.cor)} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-corpo font-medium text-tinta">{titulo}</p>
        {children && <div className="text-celula text-secundario">{children}</div>}
      </div>
      {acao && <div className="shrink-0 self-center">{acao}</div>}
    </div>
  )
}
