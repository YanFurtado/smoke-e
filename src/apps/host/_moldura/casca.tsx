// Partes visuais da moldura do HOST, montadas com os componentes de src/ui (pdv-design):
// BarraSuperior, MenuLateral (lateral no tablet e computador, lista na folha do celular) e FolhaDeBaixo.
// Medidas do desenho: pdv/design/figcraft/gerador/ui.py (topbar, sidebar, host_shell).
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarraSuperior, Botao, cx, FolhaDeBaixo, Icone, MenuLateral, type AppPdv, type GrupoMenu as GrupoMenuUi } from '@/ui'
import type { Sessao } from '@/lib/sessao'
import { HREF_APPS, textoLoja, VERSAO_SISTEMA } from './constantes'
import type { GrupoMenu, ItemMenu } from './menu'

export interface PropsCasca {
  sessao: Sessao
  menu: GrupoMenu[]
  ativo: ItemMenu | undefined
  /** Título da tela aberta (linha do ☰ no celular). */
  tituloAtual: string
  aoTrocarLoja: (lojaId: string) => void
  aoSair: () => void
  children: ReactNode
}

/** Clique com Ctrl/Cmd/Shift ou botão do meio: deixa o navegador abrir em outra aba. */
function cliqueEspecial(e: MouseEvent) {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0
}

function paraUi(menu: GrupoMenu[]): GrupoMenuUi[] {
  return menu.map((g) => ({
    titulo: g.titulo ?? undefined,
    itens: g.itens.map((i) => ({ id: i.codigo, rotulo: i.rotulo, icone: i.icone, href: i.para })),
  }))
}

function RodapeMenu({ sessao }: { sessao: Sessao }) {
  return (
    <>
      <div className="truncate">{textoLoja(sessao.loja)}</div>
      <div className="mt-1 font-mono">Versão {VERSAO_SISTEMA}</div>
    </>
  )
}

export function Casca(p: PropsCasca) {
  const navegar = useNavigate()
  const [folhaAberta, setFolhaAberta] = useState(false)
  const grupos = paraUi(p.menu)
  const itens = p.menu.flatMap((g) => g.itens)

  const escolher = (id: string, e: MouseEvent) => {
    const it = itens.find((x) => x.codigo === id)
    if (!it || cliqueEspecial(e)) return
    e.preventDefault()
    setFolhaAberta(false)
    navegar(it.para)
  }

  const trocarApp = (app: AppPdv, e: MouseEvent) => {
    if (cliqueEspecial(e)) return
    e.preventDefault()
    setFolhaAberta(false)
    navegar(HREF_APPS[app])
  }

  return (
    <div data-app="host" className="min-h-dvh bg-fundo text-tinta">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-controle focus:bg-cartao focus:px-3 focus:py-2"
      >
        Pular para o conteúdo
      </a>
      <BarraSuperior
        className="sticky top-0 z-30"
        app="host"
        usuario={p.sessao.usuario.nome}
        subtitulo={`Retaguarda · Loja ${p.sessao.loja.sigla}`}
        hrefApps={HREF_APPS}
        aoTrocarApp={trocarApp}
        direita={<MenuUsuario sessao={p.sessao} aoTrocarLoja={p.aoTrocarLoja} aoSair={p.aoSair} />}
      />
      <div className="flex">
        <div className="sticky top-14 hidden h-[calc(100dvh-56px)] shrink-0 tablet:block">
          <MenuLateral
            grupos={grupos}
            ativo={p.ativo?.codigo ?? ''}
            aoEscolher={escolher}
            rodape={<RodapeMenu sessao={p.sessao} />}
            rotulo="Menu da Retaguarda"
          />
        </div>
        <main id="conteudo" className="min-w-0 flex-1 px-4 pb-6 tablet:pb-8 tablet:pl-8 tablet:pr-5 tablet:pt-7 computador:pr-8">
          <button
            type="button"
            onClick={() => setFolhaAberta(true)}
            aria-haspopup="dialog"
            aria-expanded={folhaAberta}
            aria-label={`Abrir o menu · ${p.tituloAtual}`}
            className="-mx-4 mb-1 flex h-11 w-[calc(100%+32px)] items-center gap-2 px-4 text-left text-celula text-secundario tablet:hidden"
          >
            <Icone nome="menu" />
            <span className="truncate">{p.tituloAtual}</span>
          </button>
          {p.children}
        </main>
      </div>

      <FolhaDeBaixo
        aberta={folhaAberta}
        aoFechar={() => setFolhaAberta(false)}
        titulo="Menu"
        className="px-1"
        rodape={
          <Botao
            icone="sair"
            onClick={() => {
              setFolhaAberta(false)
              p.aoSair()
            }}
          >
            Sair
          </Botao>
        }
      >
        <MenuLateral modo="lista" grupos={grupos} ativo={p.ativo?.codigo ?? ''} aoEscolher={escolher} rotulo="Menu" />
        <div className="mt-4 flex flex-col">
          <span className="mb-2 px-3 text-meta text-apagado">Aplicativos</span>
          <ul className="flex flex-col gap-0.5">
            {(['dav', 'nfce'] as const).map((app) => (
              <li key={app}>
                <a
                  href={HREF_APPS[app]}
                  onClick={(e) => trocarApp(app, e)}
                  className="flex h-11 items-center gap-2.5 rounded-controle pl-3 pr-2 text-corpo text-secundario hover:bg-campo hover:text-tinta"
                >
                  <span aria-hidden className={cx('mx-1 size-2 shrink-0 rounded-full', app === 'dav' ? 'bg-dav' : 'bg-nfce')} />
                  {app === 'dav' ? 'Frente de caixa' : 'Cupom fiscal'}
                </a>
              </li>
            ))}
          </ul>
        </div>
        {p.sessao.lojas.length > 1 && (
          <div role="group" aria-label="Loja" className="mt-4 flex flex-col">
            <span className="mb-2 px-3 text-meta text-apagado">Loja</span>
            <ul className="flex flex-col gap-0.5">
              {p.sessao.lojas.map((l) => {
                const atual = l.id === p.sessao.loja.id
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      aria-pressed={atual}
                      onClick={() => {
                        setFolhaAberta(false)
                        if (!atual) p.aoTrocarLoja(l.id)
                      }}
                      className={cx(
                        'flex h-11 w-full items-center gap-2.5 rounded-controle pl-3 pr-2 text-left text-corpo hover:bg-campo',
                        atual ? 'text-tinta' : 'text-secundario',
                      )}
                    >
                      <Icone nome={atual ? 'ok' : 'loja'} className={atual ? 'text-tinta' : 'text-apagado'} />
                      <span className="truncate">{textoLoja(l)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        <div className="mt-6 px-3 text-meta text-apagado">
          <RodapeMenu sessao={p.sessao} />
        </div>
      </FolhaDeBaixo>
    </div>
  )
}

/** "Usuário: nome" à direita do topo. Abre trocar loja (quem vê as duas) e Sair. */
function MenuUsuario({ sessao, aoTrocarLoja, aoSair }: Pick<PropsCasca, 'sessao' | 'aoTrocarLoja' | 'aoSair'>) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!aberto) return
    const fora = (e: globalThis.MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setAberto(false)
        botao.current?.focus()
      }
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto])

  const item = 'flex h-10 w-full items-center gap-2 rounded-controle px-2 text-left text-corpo text-tinta hover:bg-campo computador:h-9'

  return (
    <div ref={caixa} className="relative">
      <button
        ref={botao}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        className="-mr-2 flex h-10 max-w-[180px] items-center rounded-controle px-2 text-celula text-secundario transition-colors duration-150 ease-padrao hover:bg-campo hover:text-tinta computador:h-9"
      >
        <span className="truncate">Usuário: {sessao.usuario.nome}</span>
      </button>
      {aberto && (
        <div
          id={id}
          role="menu"
          aria-label="Usuário"
          className="absolute right-0 top-[calc(100%+6px)] z-40 w-64 rounded-cartao border border-linha bg-cartao p-2 shadow-janela"
        >
          <div className="px-2 pb-2 pt-1">
            <div className="truncate text-corpo font-medium text-tinta">{sessao.usuario.nome}</div>
            <div className="truncate text-meta text-apagado">{sessao.usuario.perfil.nome}</div>
          </div>
          {sessao.lojas.length > 1 && (
            <div className="border-t border-linha py-1">
              <div className="px-2 pb-1 pt-2 text-meta text-apagado">Loja</div>
              {sessao.lojas.map((l) => {
                const atual = l.id === sessao.loja.id
                return (
                  <button
                    key={l.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={atual}
                    onClick={() => {
                      setAberto(false)
                      if (!atual) aoTrocarLoja(l.id)
                    }}
                    className={item}
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center">{atual && <Icone nome="ok" />}</span>
                    <span className="truncate">{textoLoja(l)}</span>
                  </button>
                )
              })}
            </div>
          )}
          <div className="border-t border-linha pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAberto(false)
                aoSair()
              }}
              className={item}
            >
              <Icone nome="sair" className="text-apagado" />
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
