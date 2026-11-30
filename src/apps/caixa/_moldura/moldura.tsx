// Moldura do caixa (DAV e NFC-e): topo, abas, rodapé de teclas e situação do servidor.
// Envolve todas as telas de /caixa. API para as telas em ./index.ts; componentes em @/ui.
import { useCallback, type FormEvent, type KeyboardEvent as KeyboardEventReact, type ReactNode } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Abas, BarraSuperior, RodapeTeclas, Situacao } from '@/ui'
import { useLeitorCodigo } from '@/lib/dispositivos'
import { ProvedorConfirmar } from './confirmar'
import { APLICATIVOS, abaAtiva, abasDoCaixa, caminhoDaTela, ehCaminhoDaVenda, modoDoCaminho, telaExiste, useModoCaixa } from './navegacao'
import { PortaoDeLogin, PortaoDoCaixa, type SituacaoCaixa } from './portao'
import { nomeDoTerminal, useSessaoCaixa } from './sessao'
import { ProvedorServidor, useSituacaoServidor, type ProvedorServidorProps } from './servidor'
import { ProvedorRodape, useGuardaDeTeclas, useTeclasDoRodape } from './teclas'

export interface MolduraCaixaProps {
  /** Só para testes: fonte da hora do servidor e relógio monotônico. */
  fonteHora?: ProvedorServidorProps['fonte']
  monotonico?: ProvedorServidorProps['monotonico']
  /** Só para testes: conteúdo no lugar do <Outlet />. */
  children?: ReactNode
  /** Vitrine e testes: situação do caixa fixa, sem perguntar ao banco (ver ./portao.tsx). */
  situacaoCaixa?: SituacaoCaixa
}

export default function MolduraCaixa({ fonteHora, monotonico, children, situacaoCaixa }: MolduraCaixaProps) {
  const modo = useModoCaixa()
  const lancarDoCaixaLivre = useLancarDoCaixaLivre()
  return (
    <PortaoDeLogin>
      <div
        data-app={modo}
        className="flex h-dvh flex-col overflow-hidden bg-fundo text-tinta"
        // tecla do rodapé clicada não tira o foco do campo de busca
        onMouseDownCapture={(e) => {
          if ((e.target as Element).closest?.('footer [aria-keyshortcuts]')) e.preventDefault()
        }}
        onKeyDown={lancarDoCaixaLivre.aoTeclar}
        onInput={lancarDoCaixaLivre.aoDigitar}
      >
        <ProvedorRodape>
          <ProvedorServidor fonte={fonteHora} monotonico={monotonico}>
            <ProvedorConfirmar>
              <Guarda />
              <Topo />
              <AbasDoCaixa />
              <AvisoSemConexao />
              <main className="relative min-h-0 flex-1 overflow-y-auto">
                <PortaoDoCaixa situacaoCaixa={situacaoCaixa}>{children ?? <Outlet />}</PortaoDoCaixa>
              </main>
              <Rodape />
            </ProvedorConfirmar>
          </ProvedorServidor>
        </ProvedorRodape>
      </div>
    </PortaoDeLogin>
  )
}

/**
 * No Caixa livre (D02) o primeiro produto abre a Venda em andamento (D04), que lança o item:
 * leitura do leitor ou Enter na busca vão para a D04 com o texto em location.state.lancar; um nome
 * digitado (primeira letra) vai para a D04 com location.state.abrirBusca, e a D04 abre a busca (D03).
 * Números esperam o Enter: o leitor digita rápido e a troca de tela no meio da leitura perderia teclas.
 * (A D02 não trata o Enter; quando tratar, o preventDefault dela tem prioridade.)
 */
function useLancarDoCaixaLivre() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const limpo = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const ativo = telaExiste('D04') && limpo === caminhoDaTela('D02')
  const ir = useCallback((lancar: string) => navegar(caminhoDaTela('D04'), { state: { lancar } }), [navegar])

  useLeitorCodigo(({ codigo, restoNoCampo }) => ir(`${restoNoCampo}${codigo}`), {
    ativo,
    ignorar: () => !!document.querySelector('[aria-modal="true"]'),
  })

  const ehBusca = (alvo: EventTarget) =>
    (alvo as HTMLElement).tagName === 'INPUT' && (alvo as HTMLElement).getAttribute('aria-label') === 'Buscar produto'

  const aoTeclar = useCallback(
    (e: KeyboardEventReact<HTMLDivElement>) => {
      if (!ativo || e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing || !ehBusca(e.target)) return
      const texto = (e.target as HTMLInputElement).value.trim()
      if (!texto) return
      e.preventDefault()
      ir(texto)
    },
    [ativo, ir],
  )

  const aoDigitar = useCallback(
    (e: FormEvent<HTMLDivElement>) => {
      if (!ativo || !ehBusca(e.target)) return
      const texto = (e.target as HTMLInputElement).value
      if (/[a-zà-úç]/i.test(texto)) navegar(caminhoDaTela('D04'), { state: { abrirBusca: texto } })
    },
    [ativo, navegar],
  )

  return { aoTeclar, aoDigitar }
}

/** F1 a F11 presos no caixa e Esc sem dono: fora da Venda, volta para a Venda. */
function Guarda() {
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const escSemDono = useCallback(() => {
    if (ehCaminhoDaVenda(pathname)) return false
    navegar(modoDoCaminho(pathname) === 'nfce' ? caminhoDaTela('N01') : caminhoDaTela('D02'))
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
