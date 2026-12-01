/*
  Peças do carrinho, usadas no painel (gaveta no computador e no tablet, tela cheia no celular) e na página
  /loja/<sigla>/carrinho: linhas com quantidade, aviso do 3 por 2 e o resumo com o total no Pix.
*/
import { Link } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { reais } from '@/ui/formato'
import { FotoMarca, Selo } from '@/ui/loja'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual } from '../../_moldura/contexto'
import type { Totais } from '../../_moldura/totais'
import type { LinhaCarrinho } from './linhas'

/** Formas aceitas no site (sem boleto, decisão P7). */
export const FORMAS_PAGAMENTO = 'Pix, crédito, débito, carteira digital e dinheiro'

function Quantidade({ linha }: { linha: LinhaCarrinho }) {
  const { carrinho, avisar, loja } = useLojaAtual()
  const { item } = linha
  const noLimite = linha.produto != null && item.quantidade >= linha.disponivel
  const menos = () => carrinho.alterar(item.produtoId, item.quantidade - 1)
  const mais = () => {
    if (noLimite) {
      avisar(`Só temos ${linha.disponivel} em estoque na loja ${loja.codigo}`)
      return
    }
    carrinho.alterar(item.produtoId, item.quantidade + 1)
  }
  return (
    <div className="flex h-10 items-center rounded-full border border-loja-linha-forte bg-loja-cartao" role="group" aria-label={`Quantidade de ${item.nome}`}>
      <button
        type="button"
        onClick={menos}
        aria-label={item.quantidade <= 1 ? `Tirar ${item.nome} do carrinho` : `Menos uma unidade de ${item.nome}`}
        className="grid size-10 place-items-center rounded-full hover:bg-loja-campo"
      >
        <Icone nome="menos" tamanho={18} />
      </button>
      <output className="w-7 text-center text-[15px] font-semibold tabular-nums" aria-live="polite">
        {item.quantidade}
      </output>
      <button
        type="button"
        onClick={mais}
        aria-disabled={noLimite || undefined}
        aria-label={`Mais uma unidade de ${item.nome}`}
        className={`grid size-10 place-items-center rounded-full hover:bg-loja-campo ${noLimite ? 'text-loja-apagado' : ''}`}
      >
        <Icone nome="mais" tamanho={18} />
      </button>
    </div>
  )
}

function AvisoLinha({ linha }: { linha: LinhaCarrinho }) {
  const { loja, carrinho } = useLojaAtual()
  const { situacao, disponivel, item } = linha
  if (situacao === 'poucas') return <p className="mt-1 text-xs text-[#9a6a00]">{`Últimas ${disponivel} unidades na loja ${loja.codigo}`}</p>
  if (situacao === 'acima')
    return (
      <p className="mt-1 text-xs font-medium text-loja-erro">
        {`Só ${disponivel} na loja ${loja.codigo}. `}
        <button type="button" className="underline" onClick={() => carrinho.alterar(item.produtoId, disponivel)}>
          {`Ficar com ${disponivel}`}
        </button>
      </p>
    )
  if (situacao === 'esgotado' || situacao === 'fora')
    return (
      <p className="mt-1 text-xs font-medium text-loja-erro">
        {situacao === 'esgotado' ? `Esgotado na loja ${loja.codigo}. ` : 'Saiu do site. '}
        <button type="button" className="underline" onClick={() => carrinho.remover(item.produtoId)}>
          Tirar do carrinho
        </button>
      </p>
    )
  return null
}

export function ListaItens({ linhas }: { linhas: LinhaCarrinho[] }) {
  return (
    <ul aria-label="Itens do carrinho" className="divide-y divide-loja-linha">
      {linhas.map((l) => (
        <li key={l.item.produtoId} className="grid grid-cols-[56px_1fr] gap-x-3 py-4 first:pt-0 tablet:grid-cols-[56px_1fr_auto]">
          <div className="size-14 overflow-hidden rounded-controle">
            {l.produto?.imagem ? (
              <img src={l.produto.imagem} alt="" className="size-full object-cover" />
            ) : (
              <FotoMarca marca={l.produto?.marca || l.item.nome.split(' ')[1] || l.item.nome} className="size-full" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-5">{l.item.nome}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-loja-apagado">
              {`${reais(l.preco)} un.`}
              {l.promo3por2 && <Selo>3 por 2</Selo>}
            </p>
            <AvisoLinha linha={l} />
          </div>
          <div className="col-start-2 mt-3 flex items-center justify-between gap-3 tablet:col-start-3 tablet:row-start-1 tablet:mt-0 tablet:grid tablet:justify-items-end tablet:gap-2">
            <Quantidade linha={l} />
            <b className="text-sm tabular-nums">{reais(l.total)}</b>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function AvisoPromo({ promo }: { promo: { unidades: number; gratis: number; faltam: number } }) {
  const { loja } = useLojaAtual()
  if (!loja.promo3por2 || promo.unidades === 0) return null
  const leveMais = promo.faltam ? `Leve mais ${promo.faltam} ${promo.faltam === 1 ? 'produto' : 'produtos'} com a etiqueta e ganhe ${promo.gratis ? 'outro' : 'um'}` : ''
  return (
    <div role="status" className="flex items-start gap-3 rounded-cartao bg-[#e2efe7] px-4 py-3 text-[13px] leading-5 text-loja-verde-escuro">
      <Icone nome={promo.gratis ? 'ok' : 'etiqueta'} tamanho={18} className="mt-0.5" />
      <p>{promo.gratis ? `Promoção 3 por 2 aplicada.${leveMais ? ` ${leveMais}.` : ''}` : `${leveMais}: na compra de 3, a de menor valor sai de graça.`}</p>
    </div>
  )
}

export function Resumo({ totais, compacto }: { totais: Totais; compacto?: boolean }) {
  return (
    <dl className="grid gap-2 text-[13px]" aria-label="Resumo do carrinho">
      <div className="flex justify-between">
        <dt className="text-loja-secundario">Subtotal</dt>
        <dd className="tabular-nums">{reais(totais.subtotal)}</dd>
      </div>
      {totais.promocao > 0 && (
        <div className="flex justify-between font-semibold text-loja-verde-escuro">
          <dt>Promoção 3 por 2</dt>
          <dd className="tabular-nums">−{reais(totais.promocao)}</dd>
        </div>
      )}
      <div className="flex justify-between">
        <dt className="text-loja-secundario">Entrega</dt>
        <dd>calculada no próximo passo</dd>
      </div>
      <div className={`mt-2 flex items-baseline justify-between ${compacto ? 'hidden tablet:flex' : ''}`}>
        <dt className="text-lg font-bold">Total</dt>
        <dd className="text-xl font-bold tabular-nums">{reais(totais.total)}</dd>
      </div>
      <div className={compacto ? 'hidden tablet:block' : ''}>
        <dt className="sr-only">No Pix</dt>
        <dd className="font-semibold text-loja-verde-escuro">{`${reais(totais.totalPix)} pagando no Pix`}</dd>
        <dd className="mt-1 text-xs text-loja-apagado">{FORMAS_PAGAMENTO}</dd>
      </div>
    </dl>
  )
}

export function CarrinhoVazio({ aoContinuar }: { aoContinuar?: () => void }) {
  const { sigla } = useLojaAtual()
  return (
    <div className="grid justify-items-center gap-3 py-12 text-center">
      <Icone nome="sacola" tamanho={40} className="text-loja-apagado" />
      <p className="font-semibold">Seu carrinho está vazio.</p>
      <p className="text-sm text-loja-secundario">Veja o que mais sai na loja e monte o seu pedido.</p>
      <Link to={caminhoLoja.categoria(sigla, 'mais-vendidos')} onClick={aoContinuar} className="text-sm font-semibold text-loja-verde-escuro hover:underline">
        Ver os mais vendidos
      </Link>
    </div>
  )
}
