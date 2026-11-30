// Moldura do caixa (DAV e NFC-e): topo, abas, rodapé de teclas e situação do servidor.
// Envolve todas as telas de /caixa. API para as telas em ./index.ts.
import { useCallback, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import './moldura.css'
import logo from './marca/logo-verde.png'
import { Tecla } from './componentes/Tecla'
import { ProvedorConfirmar } from './confirmar'
import { APLICATIVOS, abaAtiva, abasDoCaixa, caminhoDaTela, modoDoCaminho, useModoCaixa } from './navegacao'
import { nomeDoTerminal, useSessaoCaixa } from './sessao'
import { ProvedorServidor, useSituacaoServidor, type ProvedorServidorProps, type SituacaoServidor } from './servidor'
import { ProvedorTeclas, useTeclasDoRodape } from './teclas'

export interface MolduraCaixaProps {
  /** Só para testes: fonte da hora do servidor e relógio monotônico. */
  fonteHora?: ProvedorServidorProps['fonte']
  monotonico?: ProvedorServidorProps['monotonico']
  /** Só para testes: conteúdo no lugar do <Outlet />. */
  children?: ReactNode
}

export default function MolduraCaixa({ fonteHora, monotonico, children }: MolduraCaixaProps) {
  const modo = useModoCaixa()
  const navegar = useNavigate()
  const { pathname } = useLocation()

  // Esc que nenhuma tela nem janela tratou: fora da Venda, volta para a Venda.
  const escSemDono = useCallback(() => {
    const venda = modoDoCaminho(pathname) === 'nfce' ? caminhoDaTela('N01') : caminhoDaTela('D02')
    if (pathname.replace(/\/+$/, '') === venda) return false
    navegar(venda)
    return true
  }, [pathname, navegar])

  return (
    <div className="caixa-raiz flex h-dvh flex-col overflow-hidden" data-modo={modo}>
      <ProvedorTeclas escSemDono={escSemDono}>
        <ProvedorServidor fonte={fonteHora} monotonico={monotonico}>
          <ProvedorConfirmar>
            <BarraSuperior />
            <Abas />
            <AvisoSemConexao />
            <main className="relative min-h-0 flex-1 overflow-y-auto">{children ?? <Outlet />}</main>
            <Rodape />
          </ProvedorConfirmar>
        </ProvedorServidor>
      </ProvedorTeclas>
    </div>
  )
}

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--cor-app)'

/** Logo verde, "Smoke House" e o terminal; os três aplicativos; só "Usuário: nome" à direita. */
function BarraSuperior() {
  const sessao = useSessaoCaixa()
  const modo = useModoCaixa()
  return (
    <header className="flex h-[52px] shrink-0 items-center border-b border-(--linha) bg-(--cartao) px-4 md:h-14 md:px-5 xl:px-6">
      <div className="flex w-auto shrink-0 items-center gap-[11px] md:w-[200px] xl:w-[220px]">
        <img src={logo} alt="Smoke House" width={41} height={36} className="h-9 w-[41px] object-contain" />
        <div className="min-w-0">
          <p className="text-[14px] leading-5 font-medium">Smoke House</p>
          <p className="text-[12px] leading-4 text-(--apagado)">{nomeDoTerminal(sessao.terminal.numero)}</p>
        </div>
      </div>
      <nav aria-label="Aplicativos" className="hidden items-center gap-1 md:flex">
        {APLICATIVOS.map((a) => {
          const ativo = a.id === modo
          return (
            <Link
              key={a.id}
              to={a.caminho}
              aria-current={ativo ? 'page' : undefined}
              className={`flex h-9 items-center gap-1.5 rounded-lg pr-2.5 pl-3 text-[14px] leading-5 transition-colors duration-150 ${FOCO} ${
                ativo ? 'bg-(--campo) font-medium text-(--texto)' : 'text-(--texto-2) hover:bg-(--fundo)'
              }`}
            >
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: a.cor }} />
              {a.nome}
            </Link>
          )
        })}
      </nav>
      <p className="ml-auto truncate pl-3 text-[13px] leading-5 text-(--texto-2)">Usuário: {sessao.usuario.nome}</p>
    </header>
  )
}

/** Venda / DAVs emitidos / Fechamento de caixa (no NFC-e: Venda / Notas emitidas). */
function Abas() {
  const modo = useModoCaixa()
  const { pathname } = useLocation()
  const abas = abasDoCaixa(modo)
  const ativa = abaAtiva(abas, pathname)
  return (
    <nav aria-label="Abas do caixa" className="h-11 shrink-0 border-b border-(--linha) bg-(--cartao)">
      <ul className="flex h-full gap-7 overflow-x-auto px-4 [scrollbar-width:none] md:px-5 xl:px-6">
        {abas.map((a) => {
          const on = a === ativa
          return (
            <li key={a.caminho} className="flex shrink-0">
              <Link
                to={a.caminho}
                  aria-current={on ? 'page' : undefined}
                className={`relative flex items-center text-[14px] leading-5 whitespace-nowrap transition-colors duration-150 ${FOCO} ${
                  on ? 'font-medium text-(--texto)' : 'text-(--texto-2) hover:text-(--texto)'
                }`}
              >
                {a.rotulo}
                {on && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-(--cor-app)" />}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

const SITUACAO: Record<SituacaoServidor, { texto: string; cor: string }> = {
  conectado: { texto: 'Servidor conectado', cor: 'var(--positivo)' },
  conectando: { texto: 'Conectando ao servidor', cor: 'var(--aviso)' },
  'sem-conexao': { texto: 'Sem conexão com o servidor', cor: 'var(--erro)' },
}

function Situacao({ className = '' }: { className?: string }) {
  const s = SITUACAO[useSituacaoServidor()]
  return (
    <p role="status" className={`flex shrink-0 items-center gap-1.5 text-[12px] leading-5 text-(--texto-2) ${className}`}>
      <span aria-hidden="true" className="size-2 rounded-full" style={{ background: s.cor }} />
      {s.texto}
    </p>
  )
}

/** Celular não tem rodapé: a situação só aparece quando o servidor cai. */
function AvisoSemConexao() {
  const situacao = useSituacaoServidor()
  if (situacao !== 'sem-conexao') return null
  return (
    <div className="flex h-8 shrink-0 items-center border-b border-(--linha) bg-(--faixa) px-4 md:hidden">
      <Situacao />
    </div>
  )
}

/**
 * Rodapé: só as teclas da tela e a situação do servidor (especificação, Visão geral).
 * Computador: tecla desenhada + texto. Tablet: as teclas viram botões de toque. Celular: sem rodapé.
 */
function Rodape() {
  const { teclas, acionar } = useTeclasDoRodape()
  return (
    <footer className="hidden h-14 shrink-0 items-center gap-4 border-t border-(--linha) bg-(--faixa) px-5 md:flex xl:h-10 xl:px-6">
      <ul aria-label="Teclas" className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] xl:gap-5">
        {teclas.map((t) => (
          <li key={t.tecla} className="shrink-0">
            <button
              type="button"
              tabIndex={-1}
              disabled={t.desativada}
              // não tira o foco do campo de busca
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => acionar(t.tecla)}
              aria-keyshortcuts={t.tecla}
              className="flex h-10 items-center gap-2 rounded-lg bg-(--cartao) pr-4 pl-2.5 text-[13px] leading-5 font-medium text-(--texto) ring-1 ring-inset ring-(--linha) transition-colors duration-150 hover:bg-(--campo) disabled:opacity-45 xl:h-5 xl:gap-1.5 xl:rounded-none xl:bg-transparent xl:p-0 xl:text-[12px] xl:font-normal xl:text-(--texto-2) xl:ring-0 xl:hover:bg-transparent xl:hover:text-(--texto)"
            >
              <Tecla tecla={t.tecla} aria-hidden />
              {t.rotulo}
            </button>
          </li>
        ))}
      </ul>
      <Situacao />
    </footer>
  )
}
