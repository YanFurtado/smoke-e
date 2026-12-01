/*
  Topo do checkout no celular (E09 a E11): voltar, logo, "Finalizar pedido" e a sigla da loja. Sem busca,
  sem faixa de avisos e sem barra de baixo: a tela do checkout põe a própria barra fixa embaixo (total e
  Continuar). A E12 (pedido enviado) usa o topo normal da loja no celular, como na prévia; no tablet e no
  computador todas as telas do checkout usam o topo normal.
*/
import { forwardRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { logoBranco } from '@/ui/loja'
import { caminhoLoja } from './caminhos'
import { useLojaAtual } from './contexto'
import type { Sigla } from './dados'

/** Para onde o voltar do topo leva: a etapa anterior do checkout; da E09 (seus dados), o carrinho; fora do checkout, o início da loja. */
export function voltarDoCheckout(pathname: string, sigla: Sigla): string {
  const caminho = pathname.replace(/\/+$/, '') // /checkout/entrega/ vale como /checkout/entrega
  if (caminho.endsWith('/checkout/pagamento')) return caminhoLoja.checkoutEntrega(sigla)
  if (caminho.endsWith('/checkout/entrega')) return caminhoLoja.checkout(sigla)
  if (caminho.endsWith('/checkout')) return caminhoLoja.carrinho(sigla)
  return caminhoLoja.inicio(sigla)
}

export const TopoCheckout = forwardRef<HTMLElement>(function TopoCheckout(_, ref) {
  const { loja, sigla } = useLojaAtual()
  const local = useLocation()
  const navegar = useNavigate()
  const destino = voltarDoCheckout(local.pathname, sigla)
  return (
    <header ref={ref} className="loja-escuro sticky top-0 z-40 flex h-14 items-center gap-2 bg-loja-preto pl-1 pr-4 text-white">
      <button
        type="button"
        onClick={() => navegar(destino)}
        aria-label={
          destino === caminhoLoja.inicio(sigla) ? 'Voltar para a loja' : destino === caminhoLoja.carrinho(sigla) ? 'Voltar ao carrinho' : 'Voltar à etapa anterior'
        }
        className="grid size-11 shrink-0 place-items-center rounded-controle hover:bg-white/8"
      >
        <Icone nome="seta-esquerda" tamanho={22} />
      </button>
      <img src={logoBranco} alt="Smoke House" className="h-9 w-10 shrink-0 object-contain" />
      <p className="ml-1 flex-1 truncate text-[15px] font-semibold">Finalizar pedido</p>
      <span className="grid h-7 min-w-12 place-items-center rounded-full bg-loja-verde-botao px-3 text-xs font-bold" title={`Loja ${loja.nome}`}>
        {loja.codigo}
      </span>
    </header>
  )
})
