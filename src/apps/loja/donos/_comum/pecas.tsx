// promover: peças do painel dos donos (cartão, indicador, barras, título da tela). Servem para a área do colaborador também.
import type { ReactNode } from 'react'
import { cx } from '@/ui'
import { BotaoLoja, TituloPincel } from '@/ui/loja'

/** Título da tela (pincel, com a segunda palavra em verde) e a linha de apoio. `acao` fica à direita no tablet e no computador. */
export function CabecalhoDaTela({ titulo, apoio, acao }: { titulo: ReactNode; apoio?: ReactNode; acao?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 tablet:mb-6">
      <div className="min-w-0">
        <TituloPincel como="h1" tamanho="categoria" className="text-[38px]! tablet:text-[46px]!">
          {titulo}
        </TituloPincel>
        {apoio && <p className="mt-1 text-[14px] text-loja-secundario">{apoio}</p>}
      </div>
      {acao}
    </header>
  )
}

/** Cartão branco com título e, se houver, uma ação ou um total à direita do título. */
export function Cartao({
  titulo,
  lateral,
  children,
  className,
  rotuloId,
}: {
  titulo?: ReactNode
  lateral?: ReactNode
  children: ReactNode
  className?: string
  rotuloId?: string
}) {
  return (
    <section aria-labelledby={titulo ? rotuloId : undefined} className={cx('rounded-[14px] border border-loja-linha bg-loja-cartao p-4 tablet:p-5', className)}>
      {titulo && (
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 id={rotuloId} className="text-[15px] font-semibold text-loja-texto">
            {titulo}
          </h2>
          {lateral && <div className="shrink-0 text-[12px] text-loja-apagado">{lateral}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Indicador: rótulo, valor grande e uma linha de apoio. `escuro` é o destaque (faturamento, resultado). */
export function Kpi({
  rotulo,
  valor,
  apoio,
  escuro,
  tom,
  className,
}: {
  rotulo: string
  valor: ReactNode
  apoio?: ReactNode
  escuro?: boolean
  tom?: 'positivo' | 'negativo'
  className?: string
}) {
  return (
    <div
      className={cx(
        'min-w-0 rounded-[14px] border p-4',
        escuro ? 'border-loja-preto bg-loja-preto text-white' : 'border-loja-linha bg-loja-cartao text-loja-texto',
        className,
      )}
    >
      <p className={cx('text-[13px]', escuro ? 'text-white/75' : 'text-loja-secundario')}>{rotulo}</p>
      <p
        className={cx(
          'mt-1.5 break-words text-[24px] font-semibold leading-tight tablet:text-[26px]',
          escuro && 'text-loja-amarelo',
          !escuro && tom === 'positivo' && 'text-loja-verde-escuro',
          tom === 'negativo' && (escuro ? 'text-[#ff8a8c]' : 'text-loja-erro'),
        )}
      >
        {valor}
      </p>
      {apoio && <p className={cx('mt-1 text-[12.5px] leading-snug', escuro ? 'text-white/70' : 'text-loja-apagado')}>{apoio}</p>}
    </div>
  )
}

export interface ItemBarra {
  rotulo: string
  /** Valor que dá o comprimento da barra. */
  valor: number
  /** Texto à direita ("R$ 1.080,00"). */
  texto: string
  /** Texto menor depois do valor ("29%"). */
  detalhe?: string
  cor?: string
}

/** Barras horizontais simples: a maior ocupa a linha toda. */
export function BarrasH({ itens, vazio = 'Sem dados no período.' }: { itens: ItemBarra[]; vazio?: string }) {
  if (itens.length === 0) return <p className="text-[13px] text-loja-apagado">{vazio}</p>
  const maior = Math.max(...itens.map((i) => i.valor), 1)
  return (
    <ul className="grid gap-3.5">
      {itens.map((i) => (
        <li key={i.rotulo}>
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate text-loja-texto">{i.rotulo}</span>
            <span className="shrink-0">
              <b className="font-semibold">{i.texto}</b>
              {i.detalhe && <small className="ml-2 text-[12px] text-loja-apagado">{i.detalhe}</small>}
            </span>
          </div>
          <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-loja-campo">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (i.valor / maior) * 100)}%`, background: i.cor ?? '#0e0f0d' }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Carregando e erro de leitura, com "Tentar de novo". */
export function EstadoDaCarga({ erro, carregando, tentar }: { erro: string | null; carregando: boolean; tentar: () => void }) {
  if (erro)
    return (
      <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-loja-erro/30 bg-loja-erro/5 px-4 py-3 text-[14px] text-loja-erro">
        <span className="font-medium">{erro}</span>
        <BotaoLoja variante="contorno" tamanho="compacto" onClick={tentar}>
          Tentar de novo
        </BotaoLoja>
      </div>
    )
  if (carregando)
    return (
      <p role="status" className="mb-5 text-[13px] text-loja-apagado">
        Carregando…
      </p>
    )
  return null
}

/** Etiqueta pequena de situação (Novo, Atrasada…) com um ponto de cor. */
export function Ponto({ cor, children }: { cor: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: cor }} />
      {children}
    </span>
  )
}
