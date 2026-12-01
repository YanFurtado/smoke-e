// Portão de entrada do caixa: decide a tela pela sessão e pela situação do caixa do terminal.
//
//   sem login (ou recusado pelo banco)  → /host/entrar?volta=<rota atual> (o H01 devolve para "volta")
//   aba Venda, terminal sem caixa nunca → D01 Abrir caixa
//   aba Venda, último caixa fechado     → D23 Caixa fechado
//   aba Venda, caixa aberto             → D02 Caixa livre, ou D04 se o terminal tem venda aberta com itens
//   D01 ou D23 com o caixa já aberto    → D02
//
// As outras abas (DAVs emitidos, Fechamento) não passam pelo portão da situação: cada tela trata.
// A situação vem do useSituacaoCaixa() do D01 (pdv-caixa; tempo real da tabela caixas). O portão não confere
// permissão: basta estar logado (a regra do D01 confere a do usuário fixo do terminal no banco).
// Regra de verdade é do banco: o portão só escolhe a tela.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { caminhoEntrar, useSessao } from '@/lib/sessao'
import { useSituacaoCaixa, type SituacaoCaixa } from '@/apps/caixa/movimentos/D01'
import { caminhoDaTela, ehCaminhoDaVenda, modoDoCaminho, telaExiste } from './navegacao'
import { useSessaoCaixa } from './sessao'

export type { SituacaoCaixa }

// Terminal de verdade tem id uuid. Sessão de teste (term-pnz-01) não vai ao banco: o portão deixa passar.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function FonteSituacao({ aoMudar }: { aoMudar: (s: SituacaoCaixa) => void }) {
  const { situacao } = useSituacaoCaixa()
  useEffect(() => aoMudar(situacao), [situacao, aoMudar])
  return null
}

/** 'livre' = o portão não perguntou ao banco (sessão de teste ou vitrine sem situação fixa). */
export type SituacaoNoPortao = SituacaoCaixa | 'livre'
const SituacaoContext = createContext<SituacaoNoPortao>('livre')

/** Situação do caixa que o portão usou para escolher a tela (o menu F11 desativa o que pede caixa aberto). */
export function useSituacaoNoPortao(): SituacaoNoPortao {
  return useContext(SituacaoContext)
}

export interface PortaoProps {
  /** Situação fixa (vitrine e testes): não pergunta ao banco. */
  situacaoCaixa?: SituacaoCaixa
  children: ReactNode
}

/** Envolve a moldura inteira: sem login, vai para o H01 guardando onde estava. */
export function PortaoDeLogin({ children }: { children: ReactNode }) {
  const { situacao } = useSessao()
  const local = useLocation()
  if (situacao === 'anonimo' || situacao === 'erro') {
    return <Navigate to={caminhoEntrar(local.pathname, local.search, '/host/entrar')} replace />
  }
  return <>{children}</>
}

/** Envolve o conteúdo da moldura (o <Outlet />): escolhe a tela pela situação do caixa. */
export function PortaoDoCaixa(props: PortaoProps) {
  const [situacao, setSituacao] = useState<SituacaoNoPortao>('livre')
  return (
    <SituacaoContext.Provider value={situacao}>
      <EscolherTela {...props} aoSaber={setSituacao} />
    </SituacaoContext.Provider>
  )
}

function EscolherTela({ situacaoCaixa, children, aoSaber }: PortaoProps & { aoSaber: (s: SituacaoNoPortao) => void }) {
  const { situacao: situacaoSessao } = useSessao()
  const terminal = useSessaoCaixa().terminal
  const { pathname } = useLocation()
  const [lida, setLida] = useState<SituacaoCaixa>('carregando')

  const vaiAoBanco = situacaoCaixa === undefined && situacaoSessao === 'pronta' && !!terminal && UUID.test(terminal.id)
  // sem fonte do banco: forçada (vitrine), sem terminal, ou sessão de teste (passa direto)
  const situacao: SituacaoCaixa | 'livre' = situacaoCaixa
    ? situacaoCaixa
    : situacaoSessao !== 'pronta'
      ? 'carregando'
      : !terminal
        ? 'sem_terminal'
        : vaiAoBanco
          ? lida
          : 'livre'

  const fonte = vaiAoBanco ? <FonteSituacao aoMudar={setLida} /> : null
  useEffect(() => aoSaber(situacao), [situacao, aoSaber])
  const naVenda = ehCaminhoDaVenda(pathname)
  const limpo = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const noAbrirOuFechado =
    (telaExiste('D01') && limpo === caminhoDaTela('D01')) || (telaExiste('D23') && limpo === caminhoDaTela('D23'))

  if (situacao === 'livre' || situacao === 'erro') return <>{children}</>
  if (situacao === 'carregando') return fonte

  if (noAbrirOuFechado && situacao === 'aberto') {
    return <Navigate to={modoDoCaminho(pathname) === 'nfce' ? caminhoDaTela('N01') : caminhoDaTela('D02')} replace />
  }
  if (!naVenda) {
    return (
      <>
        {fonte}
        {children}
      </>
    )
  }

  if (situacao === 'sem_terminal') {
    return <AvisoNaTela titulo="Este aparelho não tem terminal" texto="Defina o terminal deste aparelho no HOST para vender." />
  }
  if (situacao === 'sem_caixa' || situacao === 'fechado') {
    const codigo = situacao === 'sem_caixa' ? 'D01' : 'D23'
    if (telaExiste(codigo)) return <Navigate to={caminhoDaTela(codigo)} replace />
    return (
      <>
        {fonte}
        <AvisoNaTela
          titulo={situacao === 'sem_caixa' ? 'Caixa ainda não aberto' : 'CAIXA FECHADO'}
          texto={`Aqui abriria o ${codigo} ${situacao === 'sem_caixa' ? 'Abrir caixa' : 'Caixa fechado'}`}
        />
      </>
    )
  }

  // aberto
  return (
    <>
      {fonte}
      {vaiAoBanco && limpo === caminhoDaTela('D02') && terminal && <VendaComItensVaiParaD04 terminalId={terminal.id} />}
      {children}
    </>
  )
}

/** No Caixa livre do DAV: se o terminal tem venda aberta com itens (de antes, ou de outra janela), vai para a D04. */
function VendaComItensVaiParaD04({ terminalId }: { terminalId: string }) {
  const navegar = useNavigate()
  useEffect(() => {
    let vivo = true
    void import('@/lib/rpc')
      .then(({ vendasAbertas }) => vendasAbertas({ p_terminal_id: terminalId, p_tipo: 'dav' }))
      .then((vendas) => {
        if (vivo && vendas.some((v) => v.qtd_itens > 0)) navegar(caminhoDaTela('D04'), { replace: true })
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [terminalId, navegar])
  return null
}

function AvisoNaTela({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-pagina-celular font-medium tablet:text-pagina">{titulo}</h1>
      <p className="mt-3 text-corpo text-secundario">{texto}</p>
    </div>
  )
}
