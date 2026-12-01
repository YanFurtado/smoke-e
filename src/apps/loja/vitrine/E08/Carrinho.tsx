/*
  E08 · Carrinho, painel (prévias: smokehouse-ecommerce/design/figcraft/previas/E08_*). Abre pelo botão
  Carrinho do topo e da barra de baixo. Computador e tablet: gaveta à direita; celular: tela cheia com o
  total e "Finalizar pedido" fixos embaixo. Esc, o X e o toque fora fecham (Sobreposicao de src/ui).
*/
import { useId } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { reais } from '@/ui/formato'
import { BotaoLoja, TituloPincel } from '@/ui/loja'
import { Sobreposicao } from '@/ui/Sobreposicao'
import { caminhoCheckout } from '../../checkout/E09/caminhos'
import { useLojaAtual } from '../../_moldura/contexto'
import type { PropsPainel } from '../../_moldura/paineis'
import { useLinhasCarrinho } from './linhas'
import { AvisoPromo, CarrinhoVazio, ListaItens, Resumo } from './Partes'

export default function PainelCarrinho({ fechar }: PropsPainel) {
  const { sigla, carrinho } = useLojaAtual()
  const navegar = useNavigate()
  const id = useId()
  const { linhas, totais, promo, problemas, carregando, erro } = useLinhasCarrinho()
  const n = carrinho.quantidade
  const finalizar = () => {
    fechar()
    navegar(caminhoCheckout.dados(sigla))
  }
  const podeFinalizar = n > 0 && problemas.length === 0 && !carregando

  return (
    <Sobreposicao
      aoFechar={fechar}
      fecharNoVeu
      posicao="baixo"
      rotuloId={id}
      semPuxador
      classeVeu="bg-loja-veu tablet:items-stretch! tablet:justify-end!"
      classePainel="h-dvh max-h-dvh! rounded-none! bg-loja-fundo text-loja-texto tablet:w-[440px] tablet:max-w-[440px]! tablet:animate-none! tablet:bg-loja-cartao"
    >
      <div id="loja-painel-carrinho" className="contents">
        <header className="loja-escuro flex h-[72px] shrink-0 items-center justify-between bg-loja-preto px-4 text-white">
          <div id={id} role="heading" aria-level={2} className="flex items-baseline gap-3">
            <TituloPincel como="p" tamanho="folha" claro>
              Seu carrinho
            </TituloPincel>
            <span className="text-sm text-white/70">{`${n} ${n === 1 ? 'item' : 'itens'}`}</span>
          </div>
          <button type="button" onClick={fechar} data-fechar aria-label="Fechar o carrinho" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 tablet:px-6">
          {n === 0 ? (
            <CarrinhoVazio aoContinuar={fechar} />
          ) : carregando ? (
            <div aria-busy className="grid gap-3">
              {carrinho.itens.map((i) => (
                <div key={i.produtoId} aria-hidden className="h-20 animate-pulse rounded-cartao bg-loja-campo" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4">
              {erro && <p role="alert" className="text-[13px] text-loja-erro">Não deu para conferir preço e estoque agora. A loja confere no pedido.</p>}
              <ListaItens linhas={linhas} />
              <AvisoPromo promo={promo} />
              <div className="rounded-cartao bg-loja-cartao p-4 tablet:hidden">
                <Resumo totais={totais} />
              </div>
              <BotaoLoja variante="contorno" tamanho="grande" larguraTotal onClick={fechar} className="border! border-loja-linha-forte! font-normal tablet:hidden">
                Continuar comprando
              </BotaoLoja>
            </div>
          )}
        </div>

        {n > 0 && !carregando && (
          <footer className="shrink-0 border-t border-loja-linha bg-loja-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] tablet:px-6 tablet:pb-6">
            <div className="hidden tablet:block">
              <Resumo totais={totais} />
            </div>
            {problemas.length > 0 && <p className="mb-2 text-xs font-medium text-loja-erro tablet:mt-3">Ajuste os itens marcados para finalizar.</p>}
            <div className="flex items-center gap-3 tablet:mt-4 tablet:grid">
              <div className="flex-1 tablet:hidden">
                <p className="text-xs text-loja-apagado">{`Total · ${reais(totais.totalPix)} no Pix`}</p>
                <p className="text-2xl font-semibold tabular-nums">{reais(totais.total)}</p>
              </div>
              <BotaoLoja variante="verde" tamanho="grande" onClick={finalizar} disabled={!podeFinalizar} className="tablet:w-full">
                Finalizar pedido
              </BotaoLoja>
              <BotaoLoja variante="contorno" tamanho="grande" onClick={fechar} className="hidden! border! border-loja-linha-forte! font-normal tablet:flex!">
                Continuar comprando
              </BotaoLoja>
            </div>
          </footer>
        )}
      </div>
    </Sobreposicao>
  )
}
