/*
  Peças que as telas da área do colaborador repetem: título da tela com a palavra em verde, cartão (painel),
  indicador (os quatro números do alto da C02 e da C07) e o estado de erro com "Tentar de novo".
*/
import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from '@/ui'
import { BotaoLoja, TituloPincel } from '@/ui/loja'

export function TituloDaTela({ children, subtitulo, acao, id }: { children: ReactNode; subtitulo?: ReactNode; acao?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <TituloPincel como="h1" tamanho="categoria">
          <span id={id}>{children}</span>
        </TituloPincel>
        {subtitulo && <p className="mt-1 text-sm text-loja-secundario tablet:text-[15px]">{subtitulo}</p>}
      </div>
      {acao}
    </div>
  )
}

export function Painel({
  titulo,
  acao,
  children,
  className,
  ...resto
}: { titulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLElement>, 'title'>) {
  return (
    <section {...resto} className={cx('min-w-0 rounded-cartao border border-loja-linha bg-loja-cartao p-4 tablet:p-5', className)}>
      {titulo && (
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold leading-6">{titulo}</h2>
          {acao}
        </header>
      )}
      {children}
    </section>
  )
}

export function Indicador({
  rotulo,
  valor,
  detalhe,
  escuro,
  carregando,
}: {
  rotulo: string
  valor: ReactNode
  detalhe?: ReactNode
  escuro?: boolean
  carregando?: boolean
}) {
  return (
    <div className={cx('min-w-0 rounded-cartao border p-4 tablet:p-5', escuro ? 'border-loja-preto bg-loja-preto text-white' : 'border-loja-linha bg-loja-cartao')}>
      <p className={cx('text-[13px] leading-5', escuro ? 'text-white/80' : 'text-loja-secundario')}>{rotulo}</p>
      {carregando ? (
        <div aria-hidden="true" className={cx('mt-2 h-8 w-28 animate-pulse rounded', escuro ? 'bg-white/15' : 'bg-loja-campo')} />
      ) : (
        <p className={cx('mt-1 text-[26px] font-bold leading-9 tracking-tight tabular-nums', escuro ? 'text-loja-amarelo' : 'text-loja-texto')}>{valor}</p>
      )}
      {detalhe && !carregando && <p className={cx('mt-1 text-xs leading-[18px]', escuro ? 'text-white/75' : 'text-loja-apagado')}>{detalhe}</p>}
    </div>
  )
}

export function ErroDeCarga({ texto, aoTentar }: { texto: string; aoTentar: () => void }) {
  return (
    <div role="alert" className="grid justify-items-start gap-3 rounded-cartao border border-loja-erro/30 bg-[#fbe3e3] p-4 text-sm text-[#7d1a1f]">
      <p>{texto}</p>
      <BotaoLoja tamanho="compacto" variante="contorno" onClick={aoTentar}>
        Tentar de novo
      </BotaoLoja>
    </div>
  )
}
