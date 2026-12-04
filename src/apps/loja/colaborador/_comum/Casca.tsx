/*
  Casca da área do colaborador (C02 a C07): guarda de sessão, topo preto com o selo da loja, abas no tablet e no
  computador e barra de baixo no celular (as cinco abas vão para lá). A C01 não usa: é a tela de entrada.
  Sem sessão válida, leva para a C01 e, depois do PIN, volta para a tela pedida.

  <Casca aba="pedidos">…conteúdo da tela…</Casca>

  Os números nas abas (Pedidos e Estoque) saem do início e do estoque que o servidor devolveu.
*/
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { cx, Icone, useTeclas, type NomeIcone } from '@/ui'
import { logoBranco } from '@/ui/loja'
import { Avatar } from './Avatar'
import { caminhoColaborador } from './caminhos'
import { limparCache, useEstoque, useInicio, usePedidos } from './dados'
import { situacaoDoEstoque, pedeAtencao } from './estoque'
import { LOJAS_DO_COLABORADOR, nomeDaLoja } from './lojas'
import { lembrarPerfil, sair, useSessaoColaborador, type SessaoColaborador } from './sessao'

export type AbaColaborador = 'inicio' | 'pedidos' | 'estoque' | 'link' | 'comissoes'

const ABAS: Array<{ id: AbaColaborador; rotulo: string; icone: NomeIcone; para: string }> = [
  { id: 'inicio', rotulo: 'Início', icone: 'grafico', para: caminhoColaborador.inicio },
  { id: 'pedidos', rotulo: 'Pedidos', icone: 'doc', para: caminhoColaborador.pedidos },
  { id: 'estoque', rotulo: 'Estoque', icone: 'caixa', para: caminhoColaborador.estoque },
  { id: 'link', rotulo: 'Meu link', icone: 'link', para: caminhoColaborador.link },
  { id: 'comissoes', rotulo: 'Comissões', icone: 'moeda', para: caminhoColaborador.comissoes },
]

export function Casca({ aba, children }: { aba: AbaColaborador; children: ReactNode }) {
  const sessao = useSessaoColaborador()
  const local = useLocation()
  if (!sessao) return <Navigate to={caminhoColaborador.entrar} state={{ de: `${local.pathname}${local.search}` }} replace />
  return (
    <CascaLogada sessao={sessao} aba={aba}>
      {children}
    </CascaLogada>
  )
}

function Contador({ n }: { n: number }) {
  if (n <= 0) return null
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-loja-amarelo px-1 text-[11px] font-bold leading-none text-loja-preto" aria-label={`${n} para ver`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

function CascaLogada({ sessao, aba, children }: { sessao: SessaoColaborador; aba: AbaColaborador; children: ReactNode }) {
  const navegar = useNavigate()
  const [menu, setMenu] = useState(false)
  const inicio = useInicio()
  const estoque = useEstoque()
  const semDono = inicio.dados?.pedidos_sem_dono ?? 0
  // os "novos" saem da lista de pedidos do colaborador (o cache divide a chamada com a C02 e a C03)
  const pedidos = usePedidos('todos')
  const novos = pedidos.dados?.filter((p) => p.situacao === 'novo').length ?? 0
  const nPedidos = semDono + novos
  const nEstoque = estoque.dados?.filter((p) => pedeAtencao(situacaoDoEstoque(p))).length ?? 0
  const contadores: Partial<Record<AbaColaborador, number>> = { pedidos: nPedidos, estoque: nEstoque }

  useEffect(() => {
    const c = inicio.dados?.colaborador
    if (c) lembrarPerfil({ slug: c.slug, nome: c.nome, sigla: sessao.sigla, cor: c.cor })
  }, [inicio.dados, sessao.sigla])

  useTeclas({ Esc: () => setMenu(false) }, { ativo: menu })

  const loja = LOJAS_DO_COLABORADOR[sessao.sigla]
  const cor = inicio.dados?.colaborador.cor

  function saindo() {
    setMenu(false)
    navegar(caminhoColaborador.entrar, { replace: true })
    limparCache()
    void sair()
  }

  const botaoTopo =
    'h-9 items-center justify-center rounded-full border-[1.5px] border-white/70 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/10'

  return (
    <div className="min-h-dvh" data-area="colaborador">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-controle bg-loja-amarelo px-4 py-2 font-semibold text-loja-preto focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>
      <header className="loja-escuro relative z-30 bg-loja-preto text-white">
        <div className="mx-auto flex h-14 max-w-[1264px] items-center gap-3 px-4 tablet:h-15 tablet:px-8">
          <Link to={caminhoColaborador.inicio} aria-label="Início da área do colaborador" className="shrink-0">
            <img src={logoBranco} alt="Smoke House" className="h-9 w-auto tablet:h-10" />
          </Link>
          <span className="truncate rounded-full bg-loja-verde-botao px-3 py-1 text-xs font-bold text-white">Área do colaborador · {loja.codigo}</span>
          <div className="ml-auto flex items-center gap-3">
            <p className="hidden text-right leading-tight tablet:block">
              <b className="block text-[15px] font-semibold">{sessao.nome}</b>
              <small className="text-xs text-white/70">Loja {nomeDaLoja(sessao.sigla)}</small>
            </p>
            <Link to={caminhoLoja.inicio(sessao.sigla)} className={cx(botaoTopo, 'hidden tablet:inline-flex')}>
              Ver loja
            </Link>
            <button type="button" onClick={saindo} className={cx(botaoTopo, 'hidden tablet:inline-flex')}>
              Sair
            </button>
            <button
              type="button"
              aria-label={`Menu de ${sessao.nome}`}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu((m) => !m)}
              className="rounded-full tablet:hidden"
            >
              <Avatar nome={sessao.nome} cor={cor} tamanho={32} />
            </button>
          </div>
        </div>
        {menu && (
          <>
            <button type="button" aria-label="Fechar menu" tabIndex={-1} onClick={() => setMenu(false)} className="fixed inset-0 z-40 cursor-default tablet:hidden" />
            <div role="menu" className="absolute right-4 top-[52px] z-50 w-60 rounded-cartao border border-white/10 bg-loja-preto-2 p-2 shadow-[0_12px_32px_rgb(0_0_0/0.4)] tablet:hidden">
              <p className="px-3 py-2 leading-tight">
                <b className="block text-sm font-semibold">{sessao.nome}</b>
                <small className="text-xs text-white/70">Loja {nomeDaLoja(sessao.sigla)}</small>
              </p>
              <Link role="menuitem" to={caminhoLoja.inicio(sessao.sigla)} className="flex h-11 items-center gap-2 rounded-controle px-3 text-sm hover:bg-white/10">
                <Icone nome="loja" tamanho={18} /> Ver loja
              </Link>
              <button role="menuitem" type="button" onClick={saindo} className="flex h-11 w-full items-center gap-2 rounded-controle px-3 text-sm hover:bg-white/10">
                <Icone nome="sair" tamanho={18} /> Sair
              </button>
            </div>
          </>
        )}
        <nav aria-label="Seções da área do colaborador" className="hidden bg-loja-preto-2 tablet:block">
          <div className="mx-auto flex h-12 max-w-[1264px] gap-7 px-8">
            {ABAS.map((a) => (
              <Link
                key={a.id}
                to={a.para}
                aria-current={a.id === aba ? 'page' : undefined}
                className={cx(
                  'relative flex items-center gap-2 text-sm transition-colors',
                  a.id === aba ? 'font-bold text-white' : 'text-white/75 hover:text-white',
                )}
              >
                {a.rotulo}
                <Contador n={contadores[a.id] ?? 0} />
                {a.id === aba && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-loja-amarelo" />}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-[1264px] px-4 pb-28 pt-6 outline-none tablet:px-8 tablet:pb-16 tablet:pt-10">
        {children}
      </main>

      <nav
        aria-label="Seções da área do colaborador"
        data-barra-colaborador
        className="loja-escuro fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-loja-preto pb-[env(safe-area-inset-bottom)] tablet:hidden"
      >
        {ABAS.map((a) => {
          const n = contadores[a.id] ?? 0
          return (
            <Link
              key={a.id}
              to={a.para}
              aria-current={a.id === aba ? 'page' : undefined}
              className={cx('flex h-16 flex-col items-center justify-center gap-1 text-[11px]', a.id === aba ? 'font-semibold text-loja-amarelo' : 'text-white/85')}
            >
              <span className="relative">
                <Icone nome={a.icone} tamanho={22} />
                {n > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 grid size-4 place-items-center rounded-full bg-loja-amarelo text-[10px] font-bold text-loja-preto" aria-label={`${n} para ver`}>
                    {n > 99 ? '99' : n}
                  </span>
                )}
              </span>
              {a.rotulo}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
