/*
  E08 · Carrinho como página (/loja/<sigla>/carrinho), dentro da moldura: as mesmas peças do painel, com o
  resumo ao lado no computador. Esc volta para o início da loja.
*/
import { Link, useNavigate } from 'react-router-dom'
import { BotaoLoja, classesBotaoLoja, TituloPincel } from '@/ui/loja'
import { useTeclas } from '@/ui/useTeclas'
import { caminhoCheckout } from '../../checkout/E09/caminhos'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual } from '../../_moldura/contexto'
import { useLinhasCarrinho } from './linhas'
import { AvisoPromo, CarrinhoVazio, ListaItens, Resumo } from './Partes'

export default function PaginaCarrinho() {
  const { sigla, carrinho } = useLojaAtual()
  const navegar = useNavigate()
  const { linhas, totais, promo, problemas, carregando, erro } = useLinhasCarrinho()
  const n = carrinho.quantidade
  useTeclas({ Esc: () => navegar(caminhoLoja.inicio(sigla)) })

  return (
    <section data-tela="E08" aria-labelledby="e08-titulo" className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 tablet:px-8 computador:px-0">
      <TituloPincel como="h1" tamanho="pagina">
        <span id="e08-titulo">
          Seu <em>carrinho</em>
        </span>
      </TituloPincel>
      <p className="mt-1 text-[13px] text-loja-apagado">{`${n} ${n === 1 ? 'item' : 'itens'}`}</p>
      {n === 0 ? (
        <CarrinhoVazio />
      ) : carregando ? (
        <div aria-busy className="mt-6 h-40 animate-pulse rounded-cartao bg-loja-campo" />
      ) : (
        <div className="mt-6 grid gap-6 computador:grid-cols-[1fr_380px] computador:items-start">
          <div className="grid gap-4 rounded-cartao bg-loja-cartao p-4 tablet:p-6">
            {erro && <p role="alert" className="text-[13px] text-loja-erro">Não deu para conferir preço e estoque agora. A loja confere no pedido.</p>}
            <ListaItens linhas={linhas} />
            <AvisoPromo promo={promo} />
          </div>
          <aside className="grid gap-3 rounded-cartao bg-loja-cartao p-4 tablet:p-6">
            <Resumo totais={totais} />
            {problemas.length > 0 && <p className="text-xs font-medium text-loja-erro">Ajuste os itens marcados para finalizar.</p>}
            <BotaoLoja variante="verde" tamanho="grande" larguraTotal disabled={problemas.length > 0} onClick={() => navegar(caminhoCheckout.dados(sigla))}>
              Finalizar pedido
            </BotaoLoja>
            <Link to={caminhoLoja.inicio(sigla)} className={`${classesBotaoLoja({ variante: 'contorno', tamanho: 'grande', larguraTotal: true })} border! border-loja-linha-forte! font-normal`}>
              Continuar comprando
            </Link>
          </aside>
        </div>
      )}
    </section>
  )
}
