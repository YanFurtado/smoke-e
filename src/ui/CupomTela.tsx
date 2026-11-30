import { useEffect, useRef } from 'react'
import { cx } from './cx'
import { numeroItem, reais } from './formato'
import { useTamanho } from './useTamanho'

export interface ItemCupom {
  /** Código de cadastro do produto (não o código de barras). */
  cadastro: string
  descricao: string
  quantidade: number
  unitario: number
  cancelado?: boolean
}

export interface ClienteCupom {
  nome: string
  documento?: string
}

export interface CupomTelaProps {
  itens: ItemCupom[]
  cliente?: ClienteCupom
  /** Padrão: "CPF/CNPJ do consumidor" (no NFC-e: "CPF na nota"). */
  rotuloDocumento?: string
  /** Padrão: "Cupom". */
  titulo?: string
  /** Índice (0 = primeiro) do item em destaque. Padrão: o último lançado. */
  destacado?: number
  /** Sem a coluna de cadastro (o código vai para a segunda linha). Padrão: automático no celular. */
  compacto?: boolean
  className?: string
}

/**
 * O cupom na tela, desenhado como bobina térmica: papel creme, Menlo, itens 001, 002…, último item
 * destacado no fundo suave do aplicativo e serrilha embaixo. Rola sozinho para o item novo.
 */
export function CupomTela({
  itens,
  cliente,
  rotuloDocumento = 'CPF/CNPJ do consumidor',
  titulo = 'Cupom',
  destacado,
  compacto,
  className,
}: CupomTelaProps) {
  const tamanho = useTamanho()
  const curto = compacto ?? tamanho === 'celular'
  const lista = useRef<HTMLOListElement>(null)
  const marcado = destacado ?? itens.length - 1

  useEffect(() => {
    const el = lista.current
    if (!el) return
    const alvo = el.children[marcado] as HTMLElement | undefined
    if (destacado == null || !alvo) {
      el.scrollTop = el.scrollHeight
      return
    }
    const topo = alvo.offsetTop
    const base = topo + alvo.offsetHeight
    if (topo < el.scrollTop) el.scrollTop = topo
    else if (base > el.scrollTop + el.clientHeight) el.scrollTop = base - el.clientHeight
  }, [itens.length, marcado, destacado])

  return (
    <section aria-label={titulo} className={cx('flex min-h-0 flex-col', className)}>
      <div className="flex min-h-0 flex-1 flex-col rounded-t-cartao border border-b-0 border-linha bg-papel">
        <div className="shrink-0 px-5 pt-4">
          <p className="text-celula text-apagado">{titulo}</p>
          {cliente ? (
            <>
              <p className="mt-0.5 text-destaque font-medium">{cliente.nome}</p>
              <p className="font-mono text-meta text-secundario">
                {rotuloDocumento}
                {'  '}
                <span className="whitespace-nowrap">{cliente.documento ?? '—'}</span>
              </p>
            </>
          ) : (
            <p className="mt-0.5 text-corpo text-secundario">Consumidor não identificado</p>
          )}
          <div aria-hidden className="mt-3 flex justify-between border-t border-linha pt-2.5 pb-1.5 font-mono text-tecla text-apagado">
            <span className="flex gap-3">
              <span className="w-6">Item</span>
              {!curto && <span className="w-12">Cód.</span>}
              <span>Descrição</span>
            </span>
            <span>Total</span>
          </div>
        </div>
        <ol ref={lista} className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {itens.map((it, i) => {
            const marca = i === marcado
            const total = it.quantidade * it.unitario
            return (
              <li
                key={i}
                aria-current={marca ? 'true' : undefined}
                className={cx('flex items-center gap-3 rounded-linha px-3 py-1.5', marca && 'bg-app-suave')}
              >
                <span className="w-6 shrink-0 self-start pt-px font-mono text-meta text-secundario">{numeroItem(i + 1)}</span>
                {!curto && <span className="w-12 shrink-0 self-start pt-px font-mono text-meta text-secundario">{it.cadastro}</span>}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cx('text-celula', marca && 'font-medium', it.cancelado && 'text-apagado line-through')}>{it.descricao}</span>
                  <span className="font-mono text-meta text-apagado">
                    {curto && `${it.cadastro} · `}
                    {numeroQtd(it.quantidade)} × {reais(it.unitario, { simbolo: false })}
                    {it.cancelado && ' · cancelado'}
                  </span>
                </span>
                <span className={cx('shrink-0 font-mono text-celula', marca && 'font-medium', it.cancelado && 'text-apagado line-through')}>
                  {reais(total, { simbolo: false })}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <div aria-hidden className="serrilha shrink-0" />
    </section>
  )
}

function numeroQtd(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toFixed(3).replace('.', ',')
}
