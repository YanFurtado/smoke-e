// promover
// Barra de vendas acima do cupom (Venda 1 · Mariana / 7 itens · R$ 100,00). Clique ou toque troca de venda,
// como o F8. A venda escolhida tem borda escura; as outras ficam na faixa.
import { cx, reais } from '@/ui'
import type { VendaAberta } from './banco'

export interface BarraVendasProps {
  vendas: VendaAberta[]
  atualId: string | null
  aoEscolher: (id: string) => void
  className?: string
}

export const textoItens = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`

export function BarraVendas({ vendas, atualId, aoEscolher, className }: BarraVendasProps) {
  return (
    <div role="tablist" aria-label="Vendas abertas" className={cx('flex min-w-0 gap-2 overflow-x-auto', className)}>
      {vendas.map((v) => {
        const ativa = v.id === atualId
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={ativa}
            // o teclado troca pelo F8; o clique não tira o foco da busca
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => aoEscolher(v.id)}
            className={cx(
              'flex min-h-12 shrink-0 flex-col items-start justify-center rounded-controle border px-3.5 py-1.5 text-left transition-colors duration-150 ease-padrao',
              'basis-[calc(50%-4px)] tablet:basis-auto',
              ativa ? 'border-tinta bg-cartao' : 'border-linha bg-faixa text-secundario hover:bg-campo',
            )}
          >
            <span className="text-celula leading-[18px]">
              Venda {v.posicao}
              {v.cliente_primeiro_nome ? ` · ${v.cliente_primeiro_nome}` : ''}
            </span>
            <span className="font-mono text-meta text-secundario">
              {textoItens(v.qtd_itens)} · {reais(Number(v.total))}
            </span>
          </button>
        )
      })}
    </div>
  )
}
