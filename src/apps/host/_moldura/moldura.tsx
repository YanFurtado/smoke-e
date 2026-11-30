// Moldura do HOST (Retaguarda): login obrigatório, menu só com as telas liberadas e registro de acessos.
// Dono: pdv-retaguarda. As telas do HOST renderizam dentro do <Outlet /> e já recebem o espaço com as bordas.
// Telas com semMoldura (H01 Entrar, catálogo) ficam fora daqui: o roteador as monta soltas.
import { useEffect, useMemo, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useMatches } from 'react-router-dom'
import { listarTelas } from '@/app/roteador'
import type { RotaTela } from '@/app/tipos'
import { caminhoEntrar, registrarAcesso, useSessao } from '@/lib/sessao'
import { Casca } from './casca'
import { destinoInicial, itemAtivo, montarMenu, PERMISSAO_HOST, URL_ENTRAR } from './menu'

interface HandleTela {
  codigo: string
  titulo: string
  permissao?: string
}

function useTelaAtual(): HandleTela | undefined {
  const matches = useMatches()
  for (let i = matches.length - 1; i >= 0; i--) {
    const h = matches[i].handle as Partial<HandleTela> | undefined
    if (h && typeof h.codigo === 'string') return h as HandleTela
  }
  return undefined
}

function Carregando() {
  return (
    <div data-app="host" className="min-h-dvh bg-fundo" aria-busy="true">
      <span className="sr-only">Carregando</span>
    </div>
  )
}

function SemTelas() {
  return (
    <div className="max-w-[520px]">
      <h1 className="text-pagina-celular font-medium tablet:text-pagina">Nenhuma tela liberada</h1>
      <p className="mt-2 text-corpo text-secundario">
        O seu usuário entrou na Retaguarda, mas ainda não tem nenhuma tela liberada. Peça ao administrador para liberar em
        Usuários e permissões.
      </p>
    </div>
  )
}

export default function Moldura() {
  const telas = useMemo(() => listarTelas(), [])
  return <MolduraHost telas={telas} />
}

/** A moldura com a lista de telas injetada (testes e vitrine usam telas falsas). */
export function MolduraHost({ telas }: { telas: RotaTela[] }) {
  const atual = useTelaAtual()
  const local = useLocation()
  const { situacao, sessao, temPermissao, trocarLoja, sair } = useSessao()
  const liberadoHost = !!sessao && temPermissao(PERMISSAO_HOST)
  const liberadaTela = liberadoHost && !!atual && temPermissao(atual.permissao)

  const menu = useMemo(() => (sessao ? montarMenu(telas, temPermissao) : []), [telas, sessao]) // eslint-disable-line react-hooks/exhaustive-deps
  const ativo = itemAtivo(menu, local.pathname)

  // Registro de acessos: cada tela aberta (entrar é gravado no H01; sair, no botão Sair).
  useEffect(() => {
    if (liberadaTela && atual && sessao) void registrarAcesso(atual.codigo, 'tela', sessao.usuario.id)
  }, [liberadaTela, atual?.codigo, sessao?.usuario.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.title = atual && liberadaTela ? `${atual.titulo} · Retaguarda · Smoke House` : 'Retaguarda · Smoke House'
  }, [atual?.titulo, liberadaTela]) // eslint-disable-line react-hooks/exhaustive-deps

  if (situacao === 'carregando') return <Carregando />
  if (!sessao) return <Navigate to={caminhoEntrar(local.pathname, local.search, URL_ENTRAR)} replace />
  if (!liberadoHost) return <Navigate to={URL_ENTRAR} replace state={{ semAcesso: true }} />

  const aoSair = async () => {
    await registrarAcesso(null, 'sair')
    await sair()
  }

  const casca = (conteudo: ReactNode, titulo: string) => (
    <Casca
      sessao={sessao}
      menu={menu}
      ativo={ativo}
      tituloAtual={titulo}
      aoTrocarLoja={(id) => trocarLoja(id)}
      aoSair={() => void aoSair()}
    >
      {conteudo}
    </Casca>
  )

  // Sem tela nesta URL (ex.: /host antes do Início existir) ou tela sem permissão: Início ou o primeiro item liberado.
  if (!atual || !liberadaTela) {
    const destino = destinoInicial(telas, temPermissao)
    if (destino && destino !== local.pathname) return <Navigate to={destino} replace />
    return casca(<SemTelas />, 'Retaguarda')
  }

  return casca(<Outlet />, ativo?.rotulo ?? atual.titulo)
}
