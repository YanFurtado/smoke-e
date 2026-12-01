/*
  Barra de baixo do celular (Início, Categorias, Buscar, Carrinho). Substitui a barra de categorias que,
  no site de hoje, cobria o checkout. Só aparece abaixo de 768 px.
*/
import { useLocation, useNavigate } from 'react-router-dom'
import { caminhoLoja } from './caminhos'
import { useLojaAtual } from './contexto'
import { Icone, type NomeIcone } from '@/ui/Icone'
import type { IdPainel } from './paineis'

export function BarraInferior() {
  const { sigla, painel, alternarPainel, abrirPainel, fecharPainel, carrinho } = useLojaAtual()
  const local = useLocation()
  const navegar = useNavigate()
  const naRota = (trecho: string) => local.pathname.startsWith(`/loja/${sigla}/${trecho}`)
  const noInicio = /^\/loja\/[^/]+\/?$/.test(local.pathname)

  const itens: Array<{ rotulo: string; icone: NomeIcone; ativo: boolean; acao: () => void; painel?: IdPainel; contador?: number }> = [
    {
      rotulo: 'Início',
      icone: 'casa',
      ativo: !painel && noInicio,
      acao: () => {
        fecharPainel()
        if (noInicio) window.scrollTo({ top: 0, behavior: 'smooth' })
        else navegar(caminhoLoja.inicio(sigla))
      },
    },
    {
      rotulo: 'Categorias',
      icone: 'menu',
      ativo: painel === 'categorias' || (!painel && naRota('categoria')),
      acao: () => alternarPainel('categorias'),
      painel: 'categorias',
    },
    {
      rotulo: 'Buscar',
      icone: 'busca',
      ativo: painel === 'busca' || (!painel && naRota('busca')),
      acao: () => {
        window.scrollTo({ top: 0 })
        abrirPainel('busca')
      },
      painel: 'busca',
    },
    {
      rotulo: 'Carrinho',
      icone: 'sacola',
      ativo: painel === 'carrinho',
      acao: () => alternarPainel('carrinho'),
      painel: 'carrinho',
      contador: carrinho.quantidade,
    },
  ]

  return (
    <nav
      aria-label="Navegação da loja"
      data-loja-barra
      className="loja-escuro fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 bg-loja-preto pb-[env(safe-area-inset-bottom)]"
    >
      {itens.map((it) => (
        <button
          key={it.rotulo}
          type="button"
          onClick={it.acao}
          aria-current={it.ativo && !it.painel ? 'page' : undefined}
          aria-expanded={it.painel ? painel === it.painel : undefined}
          className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
            it.ativo ? 'font-semibold text-loja-amarelo' : 'text-white/85'
          }`}
        >
          <span className="relative">
            <Icone nome={it.icone} tamanho={22} />
            {!!it.contador && (
              <span className="absolute -right-2.5 -top-1.5 grid size-4 place-items-center rounded-full bg-loja-amarelo text-[10px] font-bold text-loja-preto">
                {it.contador > 99 ? '99' : it.contador}
              </span>
            )}
          </span>
          {it.rotulo}
        </button>
      ))}
    </nav>
  )
}
