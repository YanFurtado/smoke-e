// Portão de entrada do caixa: decide a tela pela sessão e pela situação do caixa do terminal.
//
//   sem login (ou recusado pelo banco)  → /host/entrar?volta=<rota atual> (o H01 devolve para "volta")
//   aba Venda, terminal sem caixa nunca → D01 Abrir caixa
//   aba Venda, último caixa fechado     → D23 Caixa fechado
//   aba Venda, caixa aberto             → D02 Caixa livre, ou D04 se o terminal tem venda aberta com itens
//   D01 ou D23 com o caixa já aberto    → D02
//
// As outras abas (DAVs emitidos, Fechamento) não passam pelo portão da situação: cada tela trata.
// A situação vem do useSituacaoCaixa() do D01 (pdv-caixa) quando ele estiver juntado; até lá, do
// useSituacaoCaixaLocal() abaixo (mesmos valores). Regra de verdade é do banco: o portão só escolhe a tela.
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { caminhoEntrar, useSessao } from '@/lib/sessao'
import { caminhoDaTela, ehCaminhoDaVenda, modoDoCaminho, telaExiste } from './navegacao'
import { useSessaoCaixa } from './sessao'

export type SituacaoCaixa = 'carregando' | 'aberto' | 'fechado' | 'sem_caixa' | 'sem_terminal' | 'erro'

type HookSituacao = () => { situacao: SituacaoCaixa }

// D01 (pdv-caixa) expõe useSituacaoCaixa() em src/apps/caixa/movimentos/D01/index.ts.
const doD01 = Object.values(
  import.meta.glob<{ useSituacaoCaixa?: HookSituacao }>('../movimentos/D01/index.ts', { eager: true }),
)[0]

/** Leitura própria da situação do caixa enquanto o D01 não está juntado. */
export function useSituacaoCaixaLocal(): { situacao: SituacaoCaixa } {
  const terminalId = useSessaoCaixa().terminal?.id ?? null
  const { pathname } = useLocation()
  const [situacao, setSituacao] = useState<SituacaoCaixa>('carregando')

  useEffect(() => {
    if (!terminalId) {
      setSituacao('sem_terminal')
      return
    }
    let vivo = true
    void lerSituacaoDoBanco(terminalId)
      .then((s) => vivo && setSituacao(s))
      .catch(() => vivo && setSituacao((atual) => (atual === 'carregando' ? 'erro' : atual)))
    return () => {
      vivo = false
    }
    // relê a cada troca de tela (o D01 abre o caixa e navega; o D22 fecha e navega)
  }, [terminalId, pathname])

  return { situacao }
}

async function lerSituacaoDoBanco(terminalId: string): Promise<SituacaoCaixa> {
  const { terminalInfo } = await import('@/lib/rpc')
  const info = await terminalInfo({ p_terminal_id: terminalId })
  if (info.caixa) return 'aberto'
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase
    .from('caixas')
    .select('id')
    .eq('terminal_id', terminalId)
    .not('fechado_em', 'is', null)
    .limit(1)
  if (error) throw error
  return data && data.length > 0 ? 'fechado' : 'sem_caixa'
}

const useSituacao: HookSituacao = doD01?.useSituacaoCaixa ?? useSituacaoCaixaLocal

// Terminal de verdade tem id uuid. Sessão de teste (term-pnz-01) não vai ao banco: o portão deixa passar.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function FonteSituacao({ aoMudar }: { aoMudar: (s: SituacaoCaixa) => void }) {
  const { situacao } = useSituacao()
  useEffect(() => aoMudar(situacao), [situacao, aoMudar])
  return null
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
export function PortaoDoCaixa({ situacaoCaixa, children }: PortaoProps) {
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
