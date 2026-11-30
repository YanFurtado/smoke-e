// Partes visuais da moldura do HOST: barra superior, menu lateral, menu em folha (celular) e menu do usuário.
// Medidas do desenho (pdv/design/figcraft/gerador/ui.py: topbar, sidebar, host_shell).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import type { Sessao } from '@/lib/sessao'
import { APPS_TOPO, textoLoja, VERSAO_SISTEMA } from './constantes'
import { Icone } from './icones'
import type { GrupoMenu, ItemMenu } from './menu'
import logo from './marca/logo-verde.png'

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#134a52]'
const TRANSICAO = 'transition-[background-color,border-color,color,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]'

export interface PropsCasca {
  sessao: Sessao
  menu: GrupoMenu[]
  ativo: ItemMenu | undefined
  /** Título da tela aberta (linha do ☰ no celular). */
  tituloAtual: string
  temPermissao: (chave?: string | null) => boolean
  aoTrocarLoja: (lojaId: string) => void
  aoSair: () => void
  children: ReactNode
}

export function Casca(p: PropsCasca) {
  const [folhaAberta, setFolhaAberta] = useState(false)
  const botaoFolha = useRef<HTMLButtonElement>(null)

  const fecharFolha = () => {
    setFolhaAberta(false)
    botaoFolha.current?.focus()
  }

  return (
    <div className="min-h-dvh bg-[#f4f3ef] font-['Inter',system-ui,sans-serif] text-[14px] leading-5 text-[#1c1b18] antialiased">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2"
      >
        Pular para o conteúdo
      </a>
      <BarraSuperior {...p} />
      <div className="flex">
        <aside className="sticky top-14 hidden h-[calc(100dvh-56px)] w-[216px] shrink-0 border-r border-[#1c1b18]/10 bg-[#ebe9e3] md:flex xl:w-[248px]">
          <MenuLateral menu={p.menu} ativo={p.ativo} sessao={p.sessao} />
        </aside>
        <main id="conteudo" className="min-w-0 flex-1 px-4 pb-6 md:pb-8 md:pl-8 md:pr-5 md:pt-7 xl:pr-8">
          <button
            ref={botaoFolha}
            type="button"
            onClick={() => setFolhaAberta(true)}
            aria-haspopup="dialog"
            aria-expanded={folhaAberta}
            aria-label={`Abrir o menu · ${p.tituloAtual}`}
            className={`-mx-4 mb-1 flex h-11 w-[calc(100%+32px)] items-center gap-2 px-4 text-left text-[13px] text-[#55534d] md:hidden ${FOCO}`}
          >
            <Icone nome="menu" className="shrink-0" />
            <span className="truncate">{p.tituloAtual}</span>
          </button>
          {p.children}
        </main>
      </div>
      {folhaAberta && <FolhaMenu {...p} aoFechar={fecharFolha} />}
    </div>
  )
}

function Marca({ sessao }: { sessao: Sessao }) {
  return (
    <Link to="/host" className={`flex min-w-0 shrink-0 items-center gap-[11px] rounded-lg md:w-[200px] xl:w-[220px] ${FOCO}`}>
      <img src={logo} alt="" width={41} height={36} className="h-9 w-[41px] shrink-0 object-contain" />
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-medium leading-5">Smoke House</span>
        <span className="block truncate text-[12px] leading-4 text-[#77746c]">Retaguarda · Loja {sessao.loja.sigla}</span>
      </span>
    </Link>
  )
}

function BarraSuperior(p: PropsCasca) {
  return (
    <header className="sticky top-0 z-30 flex h-[52px] items-center gap-4 border-b border-[#1c1b18]/10 bg-white px-4 md:h-14 md:px-5 xl:px-6">
      <Marca sessao={p.sessao} />
      <nav aria-label="Aplicativos" className="hidden items-center gap-1 md:flex">
        {APPS_TOPO.filter((a) => p.temPermissao(a.permissao)).map((a) => {
          const atual = a.chave === 'host'
          return (
            <Link
              key={a.chave}
              to={a.para}
              aria-current={atual ? 'page' : undefined}
              className={`flex h-9 items-center gap-[6px] rounded-lg pl-3 pr-[10px] text-[14px] leading-5 ${TRANSICAO} ${FOCO} ${
                atual ? 'bg-[#eeece6] font-medium text-[#1c1b18]' : 'text-[#55534d] hover:bg-[#eeece6]/70 hover:text-[#1c1b18]'
              }`}
            >
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: a.cor }} />
              {a.nome}
            </Link>
          )
        })}
      </nav>
      <div className="ml-auto">
        <MenuUsuario {...p} />
      </div>
    </header>
  )
}

function MenuUsuario({ sessao, aoTrocarLoja, aoSair }: PropsCasca) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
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

  return (
    <div ref={caixa} className="relative">
      <button
        ref={botao}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        className={`-mr-2 flex h-9 max-w-[180px] items-center rounded-lg px-2 text-[13px] leading-5 text-[#55534d] hover:bg-[#eeece6] hover:text-[#1c1b18] ${TRANSICAO} ${FOCO}`}
      >
        <span className="truncate">Usuário: {sessao.usuario.nome}</span>
      </button>
      {aberto && (
        <div
          id={id}
          role="menu"
          aria-label="Usuário"
          className="absolute right-0 top-[calc(100%+6px)] z-40 w-64 rounded-xl border border-[#1c1b18]/10 bg-white p-2 shadow-[0_12px_32px_rgba(0,0,0,0.10)]"
        >
          <div className="px-2 pb-2 pt-1">
            <div className="truncate text-[14px] font-medium leading-5">{sessao.usuario.nome}</div>
            <div className="truncate text-[12px] leading-4 text-[#77746c]">{sessao.usuario.perfil.nome}</div>
          </div>
          {sessao.lojas.length > 1 && (
            <div className="border-t border-[#1c1b18]/10 py-1">
              <div className="px-2 pb-1 pt-2 text-[12px] leading-4 text-[#77746c]">Loja</div>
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
                    className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] hover:bg-[#eeece6] ${FOCO}`}
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center text-[#1c1b18]">{atual && <Icone nome="ok" />}</span>
                    <span className="truncate">{textoLoja(l)}</span>
                  </button>
                )
              })}
            </div>
          )}
          <div className="border-t border-[#1c1b18]/10 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAberto(false)
                aoSair()
              }}
              className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] hover:bg-[#eeece6] ${FOCO}`}
            >
              <Icone nome="sair" className="shrink-0 text-[#77746c]" />
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function ItemDoMenu({ item, ativo, alto = false, aoEscolher }: { item: ItemMenu; ativo: boolean; alto?: boolean; aoEscolher?: () => void }) {
  return (
    <NavLink
      to={item.para}
      end={item.caminho === ''}
      onClick={aoEscolher}
      aria-current={ativo ? 'page' : undefined}
      className={`relative mx-2 flex items-center gap-[10px] rounded-lg border pl-3 pr-2 text-[14px] leading-5 ${alto ? 'h-10' : 'h-[34px]'} ${TRANSICAO} ${FOCO} ${
        ativo
          ? 'border-[#1c1b18]/10 bg-white font-medium text-[#1c1b18]'
          : 'border-transparent text-[#55534d] hover:bg-[#1c1b18]/[0.04] hover:text-[#1c1b18]'
      }`}
    >
      {ativo && <span aria-hidden="true" className="absolute left-[-1px] top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-[2px] bg-[#134a52]" />}
      <Icone nome={item.icone} className={`shrink-0 ${ativo ? 'text-[#1c1b18]' : 'text-[#77746c]'}`} />
      <span className="truncate">{item.rotulo}</span>
    </NavLink>
  )
}

function ListaDoMenu({ menu, ativo, alto, aoEscolher }: { menu: GrupoMenu[]; ativo: ItemMenu | undefined; alto?: boolean; aoEscolher?: () => void }) {
  return (
    <>
      {menu.map((g, i) => (
        <div key={g.titulo ?? `grupo-${i}`} role="group" aria-label={g.titulo ?? 'Principal'} className={g.titulo ? 'mt-4' : ''}>
          {g.titulo && <div className="mb-2 px-5 text-[12px] leading-4 text-[#77746c]">{g.titulo}</div>}
          <ul className="flex flex-col gap-[2px]">
            {g.itens.map((it) => (
              <li key={it.codigo}>
                <ItemDoMenu item={it} ativo={ativo?.codigo === it.codigo} alto={alto} aoEscolher={aoEscolher} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}

function RodapeDoMenu({ sessao }: { sessao: Sessao }) {
  return (
    <div className="px-5 text-[12px] leading-4 text-[#77746c]">
      <div className="truncate">{textoLoja(sessao.loja)}</div>
      <div className="mt-1 font-['Menlo',ui-monospace,monospace]">Versão {VERSAO_SISTEMA}</div>
    </div>
  )
}

export function MenuLateral({ menu, ativo, sessao }: { menu: GrupoMenu[]; ativo: ItemMenu | undefined; sessao: Sessao }) {
  return (
    <nav aria-label="Menu da Retaguarda" className="flex min-h-0 w-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-4">
        <ListaDoMenu menu={menu} ativo={ativo} />
      </div>
      <div className="pb-4 pt-2">
        <RodapeDoMenu sessao={sessao} />
      </div>
    </nav>
  )
}

function FolhaMenu(p: PropsCasca & { aoFechar: () => void }) {
  const fechar = useRef<HTMLButtonElement>(null)
  const tituloId = useId()

  useEffect(() => {
    fechar.current?.focus()
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        p.aoFechar()
      }
    }
    document.addEventListener('keydown', tecla)
    return () => {
      document.body.style.overflow = anterior
      document.removeEventListener('keydown', tecla)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const apps = APPS_TOPO.filter((a) => a.chave !== 'host' && p.temPermissao(a.permissao))

  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <div aria-hidden="true" onClick={p.aoFechar} className="absolute inset-0 bg-[#1c1b18]/30 transition-opacity duration-200 starting:opacity-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="absolute inset-x-0 bottom-0 flex max-h-[calc(100dvh-48px)] flex-col rounded-t-2xl bg-white transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] starting:translate-y-full"
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-[#1c1b18]/15" />
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#1c1b18]/10 pl-6 pr-3">
          <h2 id={tituloId} className="text-[17px] font-medium leading-6">
            Menu
          </h2>
          <button
            ref={fechar}
            type="button"
            onClick={p.aoFechar}
            aria-label="Fechar o menu"
            className={`flex size-10 items-center justify-center rounded-lg text-[#77746c] hover:bg-[#eeece6] ${FOCO}`}
          >
            <Icone nome="fechar" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-2 pt-3">
          <ListaDoMenu menu={p.menu} ativo={p.ativo} alto aoEscolher={p.aoFechar} />
          {apps.length > 0 && (
            <div role="group" aria-label="Aplicativos" className="mt-4">
              <div className="mb-2 px-5 text-[12px] leading-4 text-[#77746c]">Aplicativos</div>
              <ul className="flex flex-col gap-[2px]">
                {apps.map((a) => (
                  <li key={a.chave}>
                    <Link
                      to={a.para}
                      onClick={p.aoFechar}
                      className={`mx-2 flex h-10 items-center gap-[10px] rounded-lg pl-3 pr-2 text-[14px] text-[#55534d] hover:bg-[#1c1b18]/[0.04] ${FOCO}`}
                    >
                      <span aria-hidden="true" className="mx-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: a.cor }} />
                      {a.nome}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.sessao.lojas.length > 1 && (
            <div role="group" aria-label="Loja" className="mt-4">
              <div className="mb-2 px-5 text-[12px] leading-4 text-[#77746c]">Loja</div>
              <ul className="flex flex-col gap-[2px]">
                {p.sessao.lojas.map((l) => {
                  const atual = l.id === p.sessao.loja.id
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        aria-pressed={atual}
                        onClick={() => {
                          if (!atual) p.aoTrocarLoja(l.id)
                          p.aoFechar()
                        }}
                        className={`mx-2 flex h-10 w-[calc(100%-16px)] items-center gap-[10px] rounded-lg pl-3 pr-2 text-left text-[14px] hover:bg-[#1c1b18]/[0.04] ${FOCO} ${
                          atual ? 'text-[#1c1b18]' : 'text-[#55534d]'
                        }`}
                      >
                        <span className="flex size-4 shrink-0 items-center justify-center">{atual ? <Icone nome="ok" /> : <Icone nome="loja" className="text-[#77746c]" />}</span>
                        <span className="truncate">{textoLoja(l)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#1c1b18]/10 py-3 pr-4">
          <RodapeDoMenu sessao={p.sessao} />
          <button
            type="button"
            onClick={() => {
              p.aoFechar()
              p.aoSair()
            }}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-lg border border-[#1c1b18]/10 bg-white px-4 text-[14px] font-medium ${FOCO}`}
          >
            <Icone nome="sair" className="text-[#55534d]" />
            Sair
          </button>
        </div>
      </div>
    </div>
  )
}
