// promover: lista de itens com caixa de marcar, valor pago de fato e quantidade (Troca D18 e Devolução D19).
// Marcar escolhe tudo o que ainda pode voltar; "−" e "+" ajustam a quantidade do item com mais de uma unidade.
import { useId } from 'react'
import { Botao, cx, Icone, Marcacao, reais } from '@/ui'
import type { ItemTrocavel } from './banco'

const num = (n: number) => reais(n, { simbolo: false })

export interface ItensDevolvidosProps {
  titulo: string
  itens: ItemTrocavel[]
  /** Quantidade escolhida de cada item (0 ou ausente = não escolhido). */
  qtds: Record<string, number>
  aoMudar: (item: ItemTrocavel, quantidade: number) => void
  /** Preço de tabela da venda, para "2 × 8,00 · pago 7,60". */
  preco: (itemId: string) => number | undefined
  /** Posição do item no cupom (001, 002…). */
  ordem: (itemId: string) => number
}

export function ItensDevolvidos({ titulo, itens, qtds, aoMudar, preco, ordem }: ItensDevolvidosProps) {
  const base = useId()
  const escolhidos = itens.filter((i) => (qtds[i.itemId] ?? 0) > 0).length
  return (
    <section aria-label={titulo} className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-destaque font-medium">{titulo}</h3>
        <span className="font-mono text-celula text-secundario">
          {escolhidos} de {itens.length}
        </span>
      </div>
      <ul className="flex flex-col rounded-cartao border border-linha bg-cartao px-4">
        {itens.map((i) => {
          const q = qtds[i.itemId] ?? 0
          const sem = i.disponivel <= 0
          const p = preco(i.itemId)
          return (
            <li
              key={i.itemId}
              className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t border-linha py-2 first:border-t-0 tablet:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
            >
              {/* A caixa de marcar e o texto são dois pedaços do mesmo rótulo: o texto encolhe e não passa por cima da quantidade. */}
              <Marcacao
                id={`${base}-${i.itemId}`}
                className="w-auto shrink-0"
                checked={q > 0}
                disabled={sem}
                onChange={(e) => aoMudar(i, e.target.checked ? i.disponivel : 0)}
                aria-label={i.descricao}
                rotulo={null}
              />
              <label htmlFor={`${base}-${i.itemId}`} className={cx('flex min-w-0 flex-1 items-center gap-3', sem ? 'cursor-not-allowed' : 'cursor-pointer')}>
                <span aria-hidden className="font-mono text-meta text-apagado">
                  {String(ordem(i.itemId)).padStart(3, '0')}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-corpo">{i.descricao}</span>
                  <span className="truncate font-mono text-meta text-apagado">{sem ? 'já trocado ou devolvido' : `${i.disponivel} × ${p != null ? num(p) : '—'} · pago ${num(i.valorUnitario)}`}</span>
                </span>
              </label>
              <span className={cx('w-16 text-right font-mono text-corpo tablet:col-start-4', q === 0 && 'text-apagado')}>{num(i.valorUnitario * (q > 0 ? q : i.disponivel))}</span>
              {q > 0 && i.disponivel > 1 && (
                <span className="col-span-2 col-start-2 flex items-center gap-1 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1" role="group" aria-label={`Quantidade de ${i.descricao}`}>
                  <Botao tamanho="compacto" variante="fantasma" aria-label={`Menos uma unidade de ${i.descricao}`} onClick={() => aoMudar(i, q - 1)} disabled={q <= 1}>
                    <Icone nome="menos" />
                  </Botao>
                  <span className="w-6 text-center font-mono text-celula">{q}</span>
                  <Botao tamanho="compacto" variante="fantasma" aria-label={`Mais uma unidade de ${i.descricao}`} onClick={() => aoMudar(i, q + 1)} disabled={q >= i.disponivel}>
                    <Icone nome="mais" />
                  </Botao>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
