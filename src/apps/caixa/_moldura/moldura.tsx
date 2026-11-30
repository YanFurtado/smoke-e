// Moldura do caixa (DAV e NFC-e): topo, abas, rodapé de teclas e situação do servidor.
// Envolve todas as telas de /caixa. API para as telas em ./index.ts; componentes em @/ui.
import { useCallback, type ReactNode } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Abas, BarraSuperior, RodapeTeclas, Situacao } from '@/ui'
import { ProvedorConfirmar } from './confirmar'
import { APLICATIVOS, abaAtiva, abasDoCaixa, caminhoDaTela, modoDoCaminho, useModoCaixa } from './navegacao'
import { nomeDoTerminal, useSessaoCaixa } from './sessao'
import { ProvedorServidor, useSituacaoServidor, type ProvedorServidorProps } from './servidor'
import { ProvedorRodape, useGuardaDeTeclas, useTeclasDoRodape } from './teclas'

export interface MolduraCaixaProps {
  /** Só para testes: fonte da hora do servidor e relógio monotônico. */
  fonteHora?: ProvedorServidorProps['fonte']
  monotonico?: ProvedorServidorProps['monotonico']
  /** Só para testes: conteúdo no lugar do <Outlet />. */
  children?: ReactNode
}

export default function MolduraCaixa({ fonteHora, monotonico, children }: MolduraCaixaProps) {
  const modo = useModoCaixa()
  return (
    <div
      data-app={modo}
      className="flex h-dvh flex-col overflow-hidden bg-fundo text-tinta"
      // tecla do rodapé clicada não tira o foco do campo de busca
      onMouseDownCapture={(e) => {
        if ((e.target as Element).closest?.('footer [aria-keyshortcuts]')) e.preventDefault()
      }}
    >
      <ProvedorRodape>
        <ProvedorServidor fonte={fonteHora} monotonico={monotonico}>
          <ProvedorConfirmar>
            <Guarda />
            <Topo />
            <AbasDoCaixa />
            <AvisoSemConexao />
            <main className="relative min-h-0 flex-1 overflow-y-auto">{children ?? <Outlet />}</main>
            <Rodape />
          </ProvedorConfirmar>
        </ProvedorServidor>
      </ProvedorRodape>
    </div>
  )
}

/** F1 a F11 presos no caixa e Esc sem dono: fora da Venda, volta para a Venda. */
function Guarda() {
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const escSemDono = useCallback(() => {
    const venda = modoDoCaminho(pathname) === 'nfce' ? caminhoDaTela('N01') : caminhoDaTela('D02')
    if (pathname.replace(/\/+$/, '') === venda) return false
    navegar(venda)
    return true
  }, [pathname, navegar])
  useGuardaDeTeclas(escSemDono)
  return null
}

/** Logo verde, "Smoke House" e o terminal; os três aplicativos; só "Usuário: nome" à direita. */
function Topo() {
  const sessao = useSessaoCaixa()
  const modo = useModoCaixa()
  const navegar = useNavigate()
  return (
    <BarraSuperior
      app={modo}
      usuario={sessao.usuario?.nome ?? ''}
      // sem sessão (ainda carregando ou sem login) não mostra "Usuário:" vazio
      direita={sessao.usuario ? undefined : ''}
      subtitulo={sessao.terminal ? nomeDoTerminal(sessao.terminal.numero) : 'Sem terminal'}
      hrefApps={APLICATIVOS}
      aoTrocarApp={(app, e) => {
        e.preventDefault()
        navegar(APLICATIVOS[app])
      }}
    />
  )
}

/** Venda / DAVs emitidos / Fechamento de caixa (no NFC-e: Venda / Notas emitidas). */
function AbasDoCaixa() {
  const modo = useModoCaixa()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const abas = abasDoCaixa(modo)
  const ativa = abaAtiva(abas, pathname)
  return (
    // a linha fina vai de ponta a ponta; a das Abas fica por cima dela, só embaixo das abas
    <div className="relative shrink-0 bg-cartao px-4 after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-linha tablet:px-5 computador:px-6">
      <Abas
        rotulo="Abas do caixa"
        itens={abas}
        ativa={ativa?.id ?? ''}
        aoMudar={(id) => {
          const destino = abas.find((a) => a.id === id)
          if (destino && destino.caminho !== pathname) navegar(destino.caminho)
        }}
        className="relative z-10 w-fit max-w-full"
      />
    </div>
  )
}

const TEXTO_SITUACAO = {
  conectado: 'Servidor conectado',
  conectando: 'Conectando ao servidor',
  'sem-conexao': 'Sem conexão com o servidor',
} as const

/** Celular não tem rodapé: a situação do servidor só aparece quando ele cai. */
function AvisoSemConexao() {
  if (useSituacaoServidor() !== 'sem-conexao') return null
  return (
    <div role="status" className="flex h-8 shrink-0 items-center border-b border-linha bg-faixa px-4 tablet:hidden">
      <Situacao tom="erro" className="text-meta">
        {TEXTO_SITUACAO['sem-conexao']}
      </Situacao>
    </div>
  )
}

/** Rodapé: só as teclas da tela e a situação do servidor (especificação, Visão geral). */
function Rodape() {
  const { teclas, acionar } = useTeclasDoRodape()
  const situacao = useSituacaoServidor()
  return (
    <RodapeTeclas
      teclas={teclas.map((t) => ({ ...t, aoAcionar: () => acionar(t.tecla) }))}
      servidor={situacao !== 'sem-conexao'}
      textoServidor={TEXTO_SITUACAO[situacao]}
    />
  )
}
