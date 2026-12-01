/* Resumo do pedido das telas E09 a E11 (lateral no computador e no tablet, recolhido no celular). */
import { useId, useState } from 'react'
import { Icone } from '@/ui'
import { reais } from '@/ui/formato'
import { BotaoLoja, FotoMarca } from '@/ui/loja'
import type { ItemResumo } from './itens'
import type { Totais } from './totais'

interface ResumoProps {
  codigoLoja: string
  itens: ItemResumo[]
  totais: Totais
  descontoPixPct: number
  /** Linha da entrega: "Retirada na loja · Grátis" até a E10 decidir. */
  entrega: { rotulo: string; valor: string }
  semDados: boolean
  /** Lendo o catálogo (etiqueta 3 por 2): aria-busy até as contas ficarem certas. */
  carregando?: boolean
  /** Com a forma de pagamento escolhida (E11): total dela e a linha de baixo. Sem isto, mostra o total no Pix. */
  totalFinal?: { valor: number; nota?: string }
  colaborador: string | null
  editarCarrinho: () => void
}

const marcaDe = (i: ItemResumo) => i.info?.marca || i.nome.split(' ').slice(0, 2).join(' ')

function Linhas({ itens }: { itens: ItemResumo[] }) {
  return (
    <ul aria-label="Itens do pedido" className="grid gap-4">
      {itens.map((i) => (
        <li key={i.produtoId} className="flex items-start gap-3">
          <FotoMarca marca={marcaDe(i)} className="size-11 shrink-0 rounded-controle" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-[18px] text-loja-texto">{i.nome}</p>
            <p className="mt-0.5 text-xs text-loja-apagado">
              {i.quantidade} × {reais(i.preco)}
            </p>
          </div>
          <p className="shrink-0 text-[13px] font-semibold">{reais(i.preco * i.quantidade)}</p>
        </li>
      ))}
    </ul>
  )
}

function Contas({ totais, descontoPixPct, entrega, semDados, totalFinal }: Pick<ResumoProps, 'totais' | 'descontoPixPct' | 'entrega' | 'semDados' | 'totalFinal'>) {
  const pix = totalFinal ? totais.descontoPix : totais.subtotal - totais.promocao - totais.totalPix + totais.taxaEntrega
  return (
    <>
      <dl className="grid gap-2 text-[13px]">
        <div className="flex justify-between gap-4 text-loja-secundario">
          <dt>Subtotal</dt>
          <dd>{reais(totais.subtotal)}</dd>
        </div>
        {totais.promocao > 0 && (
          <div className="flex justify-between gap-4 text-loja-verde-escuro">
            <dt>Promoção 3 por 2</dt>
            <dd>-{reais(totais.promocao)}</dd>
          </div>
        )}
        {descontoPixPct > 0 && pix > 0 && (
          <div className="flex justify-between gap-4 text-loja-verde-escuro">
            <dt>Desconto Pix ({descontoPixPct}%)</dt>
            <dd>-{reais(pix)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 text-loja-secundario">
          <dt>{entrega.rotulo}</dt>
          <dd className="text-loja-texto">{entrega.valor}</dd>
        </div>
      </dl>
      <div className="mt-4 border-t border-loja-linha pt-4">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-base font-semibold">Total</span>
          <span className="text-[22px] font-bold" data-total>
            {reais(totalFinal ? totalFinal.valor : totais.totalPix)}
          </span>
        </div>
        {totalFinal ? (
          totalFinal.nota && <p className="mt-1 text-right text-xs text-loja-secundario">{totalFinal.nota}</p>
        ) : (
          descontoPixPct > 0 && <p className="mt-1 text-right text-xs text-loja-verde-escuro">com {descontoPixPct}% de desconto no Pix</p>
        )}
        {semDados && (
          <p role="note" className="mt-3 text-xs text-loja-apagado">
            Não conseguimos conferir as promoções agora. Os descontos são confirmados no fim do pedido.
          </p>
        )}
      </div>
    </>
  )
}

/** Computador e tablet: cartão ao lado do formulário. */
export function ResumoLateral(p: ResumoProps) {
  return (
    <aside aria-label={`Resumo do pedido · loja ${p.codigoLoja}`} aria-busy={p.carregando ?? false} className="rounded-cartao border border-loja-linha bg-loja-cartao p-5 computador:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">Resumo · loja {p.codigoLoja}</h2>
        <span className="text-xs text-loja-apagado">
          {p.totais.quantidade} {p.totais.quantidade === 1 ? 'item' : 'itens'}
        </span>
      </div>
      <Linhas itens={p.itens} />
      <div className="mt-5 border-t border-loja-linha pt-4">
        <Contas totais={p.totais} descontoPixPct={p.descontoPixPct} entrega={p.entrega} semDados={p.semDados} totalFinal={p.totalFinal} />
      </div>
      {p.colaborador && (
        <p className="mt-3 text-xs text-loja-secundario">
          Atendimento: <b className="font-semibold text-loja-texto">{p.colaborador}</b>
        </p>
      )}
      <BotaoLoja variante="contorno" larguraTotal className="mt-4" onClick={p.editarCarrinho}>
        Editar carrinho
      </BotaoLoja>
    </aside>
  )
}

/** Celular: faixa que abre e fecha com os itens e as contas. */
export function ResumoRecolhido(p: ResumoProps) {
  const [aberto, setAberto] = useState(false)
  const id = useId()
  return (
    <section aria-label="Resumo do pedido" aria-busy={p.carregando ?? false} className="rounded-cartao border border-loja-linha bg-loja-cartao">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto((a) => !a)}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-controle bg-app-suave text-loja-verde-escuro">
          <Icone nome="caixa" tamanho={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Resumo do pedido</span>
          <span className="block text-xs text-loja-apagado">
            {p.totais.quantidade} {p.totais.quantidade === 1 ? 'item' : 'itens'} · loja {p.codigoLoja}
          </span>
        </span>
        <span className="text-base font-bold">{reais(p.totalFinal ? p.totalFinal.valor : p.totais.totalPix)}</span>
        <Icone nome={aberto ? 'seta-cima' : 'seta-baixo'} tamanho={18} className="text-loja-secundario" />
      </button>
      <div id={id} hidden={!aberto} className="border-t border-loja-linha px-4 pt-4 pb-4">
        <Linhas itens={p.itens} />
        <div className="mt-4 border-t border-loja-linha pt-4">
          <Contas totais={p.totais} descontoPixPct={p.descontoPixPct} entrega={p.entrega} semDados={p.semDados} totalFinal={p.totalFinal} />
        </div>
        {p.colaborador && (
          <p className="mt-3 text-xs text-loja-secundario">
            Atendimento: <b className="font-semibold text-loja-texto">{p.colaborador}</b>
          </p>
        )}
        <BotaoLoja variante="contorno" larguraTotal className="mt-4" onClick={p.editarCarrinho}>
          Editar carrinho
        </BotaoLoja>
      </div>
    </section>
  )
}
