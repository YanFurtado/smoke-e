// promover: peças do painel dos donos (cartão, indicador, barras, título da tela). Servem para a área do colaborador também.
import type { ReactNode } from 'react'
import { cx, Icone } from '@/ui'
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
  compacto,
  className,
}: {
  rotulo: string
  valor: ReactNode
  apoio?: ReactNode
  escuro?: boolean
  tom?: 'positivo' | 'negativo'
  /** Valor em dinheiro numa coluna estreita (duas por linha no celular): letra menor para caber numa linha. */
  compacto?: boolean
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
          'mt-1.5 wrap-break-word font-semibold leading-tight tablet:text-[26px]',
          compacto ? 'text-[20px]' : 'text-[24px]',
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

/** Lista de escolha nativa (abre a roleta no celular), com a cara dos campos da Loja. O rótulo vai em aria-label ou em `rotulo` visível. */
export function SelecaoLoja({
  rotulo,
  visivel,
  desativado,
  valor,
  opcoes,
  aoMudar,
  className,
  id,
}: {
  rotulo: string
  /** Mostra o rótulo em cima do campo. Sem isto, só leitor de tela. */
  visivel?: boolean
  desativado?: boolean
  valor: string
  opcoes: { valor: string; rotulo: string }[]
  aoMudar: (v: string) => void
  className?: string
  id?: string
}) {
  return (
    <label className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <span className={visivel ? 'text-[13px] font-medium text-loja-secundario' : 'sr-only'}>{rotulo}</span>
      <span className="relative flex items-center">
        <select
          id={id}
          disabled={desativado}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          className="h-12 w-full min-w-0 appearance-none truncate rounded-controle border-[1.5px] border-loja-linha bg-loja-cartao pl-3.5 pr-10 text-base text-loja-texto outline-none transition-[border-color,box-shadow] duration-150 ease-padrao focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)] disabled:opacity-60 tablet:text-[15px]"
        >
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <Icone nome="seta-baixo" tamanho={18} className="pointer-events-none absolute right-3 text-loja-apagado" />
      </span>
    </label>
  )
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
