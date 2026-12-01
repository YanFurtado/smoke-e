// H24 · rota /host/relatorios/visualizar?r=<relatório>&de=AAAA-MM-DD&ate=AAAA-MM-DD&op=<operador>
// Lê a hora do servidor, confere o período (fim antes do início e data futura são recusados),
// carrega os dados (só leitura) e abre a pré-visualização. Esc volta para a tela anterior.

import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { HREF_APPS } from '@/apps/host/_moldura/constantes'
import { caminhoEntrar, useSessao, type Sessao } from '@/lib/sessao'
import { Aviso, BarraSuperior, Botao, cx, useTamanho, useTeclas, type AppPdv } from '@/ui'
import { acharRelatorio, RELATORIO_PADRAO, type RelatorioDoCatalogo } from '../_motor/catalogo'
import { FiltroPeriodoOperador } from '../_motor/FiltroPeriodoOperador'
import { enderecoDoRelatorio, lerEndereco, periodoDoAtalho, validarFiltros, type ErrosFiltro } from '../_motor/filtros'
import { dataNaLoja } from '../_motor/formatos'
import { agoraDoServidor, codigoDoErro, empresaDaLoja, listarOperadores, type Operador } from '../_motor/leituras'
import type { ContextoEmissao, DadosRelatorio, FiltrosRelatorio } from '../_motor/tipos'
import { PreVisualizacao } from './PreVisualizacao'

export const VOLTAR_PADRAO = '/host/relatorios'
export const PERMISSOES_H24 = ['host.acessar', 'relatorios.ver'] as const

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; mensagem: string; detalhe?: string; definitivo?: boolean }
  | { fase: 'invalido'; relatorio: RelatorioDoCatalogo; hoje: string; filtros: FiltrosRelatorio; erros: ErrosFiltro; operadores: Operador[] }
  | { fase: 'pronto'; relatorio: RelatorioDoCatalogo; dados: DadosRelatorio; contexto: ContextoEmissao; filtros: FiltrosRelatorio }

// A H24 fica fora da moldura (largura toda), então ela mesma exige login e a permissão de relatórios.
export default function Tela() {
  const { situacao, sessao, temPermissao } = useSessao()
  const local = useLocation()
  if (situacao === 'carregando') return <div data-app="host" className="min-h-dvh bg-fundo" aria-busy="true" />
  if (!sessao) return <Navigate to={caminhoEntrar(local.pathname, local.search, '/host/entrar')} replace />
  return <TelaComSessao sessao={sessao} liberado={PERMISSOES_H24.every((p) => temPermissao(p))} tem={temPermissao} />
}

function TelaComSessao({ sessao, liberado, tem }: { sessao: Sessao; liberado: boolean; tem: (chave?: string | null) => boolean }) {
  const local = useLocation()
  const navegar = useNavigate()
  const [estado, setEstado] = useState<Estado>(liberado ? { fase: 'carregando' } : { fase: 'erro', mensagem: 'Relatórios não liberados para o seu usuário', definitivo: true })
  const [tentativa, setTentativa] = useState(0)
  const loja = sessao.loja
  const usuario = sessao.usuario.nome

  const voltar = useCallback(() => {
    // Sem tela anterior no histórico (endereço aberto direto), volta para Relatórios.
    if (local.key === 'default') navegar(VOLTAR_PADRAO)
    else navegar(-1)
  }, [local.key, navegar])

  useEffect(() => {
    if (!liberado) return
    let vivo = true
    setEstado({ fase: 'carregando' })
    ;(async () => {
      const params = new URLSearchParams(local.search)
      const { id, filtros: daUrl } = lerEndereco(params)
      const relatorio = acharRelatorio(id ?? RELATORIO_PADRAO)
      if (!relatorio) return setEstado({ fase: 'erro', mensagem: 'Relatório não encontrado', definitivo: true })
      if (!tem(relatorio.definicao.permissao)) return setEstado({ fase: 'erro', mensagem: 'Relatório não liberado para o seu usuário', definitivo: true })
      const carregar = relatorio.carregar
      if (!carregar) return setEstado({ fase: 'erro', mensagem: 'Relatório em preparação', detalhe: relatorio.definicao.titulo, definitivo: true })

      let agora: string
      try {
        agora = await agoraDoServidor()
      } catch {
        if (vivo) setEstado({ fase: 'erro', mensagem: 'Sem conexão com o servidor', detalhe: 'O relatório usa a data e a hora do servidor' })
        return
      }
      const hoje = dataNaLoja(agora)
      if (!hoje) return vivo && setEstado({ fase: 'erro', mensagem: 'Hora do servidor inválida' })

      const [operadores, empresa] = await Promise.all([listarOperadores().catch(() => [] as Operador[]), empresaDaLoja(loja)])
      if (!vivo) return
      const base: FiltrosRelatorio = daUrl ?? { ...periodoDoAtalho('este-mes', hoje), operadorId: null }
      const op = operadores.find((o) => o.id === base.operadorId)
      const filtros: FiltrosRelatorio = { ...base, operadorNome: op?.nome ?? (base.operadorId ? 'Operador' : null) }

      const v = validarFiltros(filtros, hoje, relatorio.definicao.filtros)
      const erros: ErrosFiltro = v.ok ? {} : { ...v.erros }
      if (filtros.operadorId && !op && relatorio.definicao.filtros.operador) erros.operador = 'Operador não encontrado'
      if (Object.keys(erros).length) return setEstado({ fase: 'invalido', relatorio, hoje, filtros, erros, operadores })

      try {
        const dados = await carregar(filtros, { lojaId: loja.id })
        if (vivo) setEstado({ fase: 'pronto', relatorio, dados, contexto: { empresa, usuario, emitidoEm: agora }, filtros })
      } catch (e) {
        if (!vivo) return
        const codigo = codigoDoErro(e)
        // nao_implementado: a consulta do banco ainda não existe para este relatório
        if (codigo === 'nao_implementado') setEstado({ fase: 'erro', mensagem: 'Relatório em preparação', detalhe: relatorio.definicao.titulo, definitivo: true })
        // ErroRpc já traz o texto para a tela (ex.: "Você não tem permissão para esta função")
        else setEstado({ fase: 'erro', mensagem: codigo && e instanceof Error ? e.message : 'Não foi possível ler os dados do relatório' })
      }
    })()
    return () => {
      vivo = false
    }
    // a loja e o usuário entram no cabeçalho: trocou, recarrega
  }, [local.search, tentativa, liberado, loja.id, usuario]) // eslint-disable-line react-hooks/exhaustive-deps

  const trocarApp = (app: AppPdv, e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navegar(HREF_APPS[app])
  }

  return (
    <div data-app="host" className={cx('flex min-h-dvh flex-col text-tinta', estado.fase === 'pronto' ? 'bg-faixa' : 'bg-fundo')}>
      <BarraSuperior app="host" usuario={usuario} subtitulo={`Retaguarda · Loja ${loja.sigla}`} hrefApps={HREF_APPS} aoTrocarApp={trocarApp} />
      {estado.fase === 'pronto' ? (
        <PreVisualizacao
          definicao={estado.relatorio.definicao}
          dados={estado.dados}
          contexto={estado.contexto}
          filtros={estado.filtros}
          aoFechar={voltar}
        />
      ) : estado.fase === 'invalido' ? (
        <PeriodoInvalido
          estado={estado}
          aoFechar={voltar}
          aoConfirmar={(f) => navegar(enderecoDoRelatorio(estado.relatorio.definicao.id, f), { replace: true })}
        />
      ) : estado.fase === 'erro' ? (
        <Mensagem aoFechar={voltar}>
          <Aviso
            tom="erro"
            titulo={estado.mensagem}
            acao={
              !estado.definitivo ? (
                <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
                  Tentar de novo
                </Botao>
              ) : undefined
            }
          >
            {estado.detalhe}
          </Aviso>
        </Mensagem>
      ) : (
        <Mensagem aoFechar={voltar}>
          <p className="py-16 text-center text-celula text-apagado" role="status">
            Abrindo o relatório
          </p>
        </Mensagem>
      )}
    </div>
  )
}

function Mensagem({ aoFechar, children }: { aoFechar: () => void; children: ReactNode }) {
  const celular = useTamanho() === 'celular'
  useTeclas({ Esc: aoFechar })
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 tablet:px-5 tablet:py-10">
      {children}
      <div>
        <Botao variante="fantasma" tecla={celular ? undefined : 'Esc'} onClick={aoFechar}>
          Voltar
        </Botao>
      </div>
    </main>
  )
}

function PeriodoInvalido({
  estado,
  aoFechar,
  aoConfirmar,
}: {
  estado: Extract<Estado, { fase: 'invalido' }>
  aoFechar: () => void
  aoConfirmar: (f: FiltrosRelatorio) => void
}) {
  const [filtros, setFiltros] = useState(estado.filtros)
  const [erros, setErros] = useState<ErrosFiltro>(estado.erros)
  const aceitos = estado.relatorio.definicao.filtros
  const celular = useTamanho() === 'celular'
  const confirmar = () => {
    const v = validarFiltros(filtros, estado.hoje, aceitos)
    if (!v.ok) return setErros(v.erros)
    aoConfirmar(filtros)
  }
  useTeclas({ Esc: aoFechar, Enter: confirmar }, { tambemEmCampo: true })
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 tablet:px-5 tablet:py-10">
      <div>
        <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">{estado.relatorio.definicao.titulo}</h1>
      </div>
      <Aviso tom="erro" titulo="Período inválido" />
      <section className="rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
        <FiltroPeriodoOperador
          valor={filtros}
          aoMudar={(f) => {
            setFiltros(f)
            setErros({})
          }}
          operadores={estado.operadores}
          hoje={estado.hoje}
          aceitos={aceitos}
          erros={erros}
        />
      </section>
      <div className="flex flex-wrap gap-2">
        <Botao variante="principal" tecla={celular ? undefined : 'Enter'} onClick={confirmar}>
          Pré-visualizar
        </Botao>
        <Botao variante="fantasma" tecla={celular ? undefined : 'Esc'} onClick={aoFechar}>
          Voltar
        </Botao>
      </div>
    </main>
  )
}
