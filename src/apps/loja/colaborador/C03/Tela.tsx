/*
  C03 · Pedidos do colaborador (prévias: smokehouse-ecommerce/design/figcraft/previas/C03_*).
  Em andamento, sem atendente, concluídos, cancelados e todos; cada pedido abre com a linha do tempo, os itens,
  o cliente e as ações (próximo passo, WhatsApp, cancelar; assumir quando ainda não tem dono).
  Os pedidos, os totais e a comissão vêm do servidor; quem muda a situação é colaborador_avancar_pedido.
  URL: ?filtro=ativos|sem|concluidos|cancelados|todos e ?pedido=PNZ-1048 (abre o pedido; a C02 liga para cá).
*/
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { STICKERS } from '@/apps/loja/_moldura/marca'
import { colaboradorAssumirPedido, colaboradorAvancarPedido, type PedidoSite } from '@/lib/rpc'
import { cx, Icone } from '@/ui'
import { classesBotaoLoja } from '@/ui/loja'
import { useAvisoRapido } from '../_comum/AvisoRapido'
import { ErroDeCarga, TituloDaTela } from '../_comum/Blocos'
import { Casca } from '../_comum/Casca'
import { caminhoColaborador } from '../_comum/caminhos'
import { invalidar, textoDoErro, useComissoes, usePedidos } from '../_comum/dados'
import { agoraDoServidor } from '../_comum/formato'
import { emAndamento, ROTULO_DA_SITUACAO } from '../_comum/Pilula'
import { tratarErroDeSessao, useSessaoColaborador } from '../_comum/sessao'
import { CartaoDoPedido, type ComissaoDoPedido } from './Cartao'
import { FILTROS, filtroValido, pertenceAoFiltro, type FiltroDePedidos, type SituacaoDeDestino } from './regras'

export default function Pedidos() {
  return (
    <Casca aba="pedidos">
      <Conteudo />
    </Casca>
  )
}

const TEXTO_VAZIO: Record<FiltroDePedidos, string> = {
  ativos: 'Nenhum pedido em andamento. Os pedidos aparecem aqui assim que alguém compra pelo seu link.',
  sem: 'Nenhum pedido da loja esperando atendente.',
  concluidos: 'Você ainda não concluiu nenhum pedido.',
  cancelados: 'Nenhum pedido cancelado.',
  todos: 'Os pedidos aparecem aqui assim que alguém compra pelo seu link.',
}

function Conteudo() {
  const sessao = useSessaoColaborador()
  const [params, setParams] = useSearchParams()
  const filtro = filtroValido(params.get('filtro'))
  const codigoDaUrl = params.get('pedido')
  const meus = usePedidos('todos')
  const semDono = usePedidos('sem_dono')
  const comissoes = useComissoes()
  const { aviso, avisar } = useAvisoRapido()
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set())
  const [destaque, setDestaque] = useState<string | null>(null)
  const jaAbriu = useRef<string | null>(null)

  const agora = agoraDoServidor()
  const lista = meus.dados
  const sem = semDono.dados

  const contagens = useMemo(
    () => ({
      ativos: lista?.filter((p) => emAndamento(p.situacao)).length,
      sem: sem?.length,
      concluidos: lista?.filter((p) => p.situacao === 'concluido').length,
      cancelados: lista?.filter((p) => p.situacao === 'cancelado').length,
      todos: lista?.length,
    }),
    [lista, sem],
  )

  const comissaoPorCodigo = useMemo(() => {
    const m = new Map<string, ComissaoDoPedido>()
    comissoes.dados?.extrato.forEach((e) => m.set(e.pedido, { comissao: e.comissao, situacao: e.situacao }))
    return m
  }, [comissoes.dados])

  const mostrados: PedidoSite[] = filtro === 'sem' ? (sem ?? []) : (lista ?? []).filter((p) => pertenceAoFiltro(p, filtro))

  function mudarFiltro(f: FiltroDePedidos) {
    const novo = new URLSearchParams(params)
    novo.delete('pedido')
    if (f === 'ativos') novo.delete('filtro')
    else novo.set('filtro', f)
    setParams(novo, { replace: true })
  }

  // ?pedido=PNZ-1048: abre o pedido (no filtro certo) uma vez, com um destaque que some
  useEffect(() => {
    if (!codigoDaUrl || jaAbriu.current === codigoDaUrl || !lista || !sem) return
    const achado = lista.find((p) => p.codigo === codigoDaUrl) ?? sem.find((p) => p.codigo === codigoDaUrl)
    jaAbriu.current = codigoDaUrl
    if (!achado) return
    setAbertos((a) => new Set(a).add(achado.id))
    setDestaque(achado.id)
    const noFiltro = filtro === 'sem' ? sem.some((p) => p.id === achado.id) : pertenceAoFiltro(achado, filtro as Exclude<FiltroDePedidos, 'sem'>)
    if (!noFiltro) {
      const certo: FiltroDePedidos = !lista.some((p) => p.id === achado.id) ? 'sem' : (['ativos', 'concluidos', 'cancelados'] as const).find((f) => pertenceAoFiltro(achado, f)) ?? 'todos'
      const novo = new URLSearchParams(params)
      if (certo === 'ativos') novo.delete('filtro')
      else novo.set('filtro', certo)
      setParams(novo, { replace: true })
    }
    const t = setTimeout(() => setDestaque(null), 2500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoDaUrl, lista, sem])

  function alternar(id: string) {
    setAbertos((a) => {
      const n = new Set(a)
      if (!n.delete(id)) n.add(id)
      return n
    })
  }

  async function avancar(p: PedidoSite, para: SituacaoDeDestino) {
    if (!sessao) return 'Sessão expirada. Entre de novo com o seu PIN'
    try {
      await colaboradorAvancarPedido({ p_sessao: sessao.token, p_pedido_id: p.id, p_situacao: para })
      avisar(para === 'cancelado' ? `${p.codigo} cancelado. A reserva do estoque foi solta.` : `${p.codigo}: ${ROTULO_DA_SITUACAO[para]}`)
      invalidar()
      return null
    } catch (e) {
      tratarErroDeSessao(e)
      invalidar() // pode ter mudado por outro lado (o cliente, os donos): busca de novo
      return textoDoErro(e, 'Não foi possível atualizar o pedido. Confira a internet e tente de novo')
    }
  }

  async function assumir(p: PedidoSite) {
    if (!sessao) return 'Sessão expirada. Entre de novo com o seu PIN'
    try {
      await colaboradorAssumirPedido({ p_sessao: sessao.token, p_pedido_id: p.id })
      avisar(`Pedido ${p.codigo} agora é seu`)
      setAbertos((a) => new Set(a).add(p.id))
      setDestaque(p.id)
      setTimeout(() => setDestaque(null), 2500)
      const novo = new URLSearchParams(params)
      novo.delete('filtro')
      novo.delete('pedido')
      setParams(novo, { replace: true })
      invalidar()
      return null
    } catch (e) {
      tratarErroDeSessao(e)
      invalidar()
      return textoDoErro(e, 'Não foi possível assumir o pedido. Tente de novo')
    }
  }

  const falha = [meus, semDono].find((c) => c.erro && c.dados === undefined)

  return (
    <div data-tela="C03">
      <TituloDaTela
        id="c03-titulo"
        subtitulo="Pedidos feitos pelo seu link e vendas registradas no balcão"
        acao={
          <Link to={caminhoColaborador.balcao} className={cx(classesBotaoLoja({ variante: 'verde', tamanho: 'medio' }), 'w-full tablet:w-auto')}>
            <Icone nome="mais" tamanho={18} /> Venda no balcão
          </Link>
        }
      >
        Seus <em>pedidos</em>
      </TituloDaTela>

      <div role="group" aria-label="Filtrar pedidos" className="mt-5 flex flex-wrap gap-2">
        {FILTROS.map((f) => {
          const ativo = f.id === filtro
          const n = contagens[f.id]
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={ativo}
              onClick={() => mudarFiltro(f.id)}
              className={cx(
                'inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-4 text-sm font-semibold transition-colors',
                ativo ? 'border-loja-preto bg-loja-preto text-white' : 'border-loja-linha bg-loja-cartao hover:border-loja-linha-forte',
              )}
            >
              {f.rotulo}
              {n != null && <em className={cx('text-xs font-semibold not-italic tabular-nums', ativo ? 'text-white/70' : 'text-loja-apagado')}>{n}</em>}
            </button>
          )
        })}
      </div>

      <div className="mt-5 grid gap-3" aria-live="polite" aria-busy={meus.carregando}>
        {falha && <ErroDeCarga texto={textoDoErro(falha.erro)} aoTentar={() => void falha.recarregar()} />}
        {!falha && (filtro === 'sem' ? semDono.carregando : meus.carregando) &&
          [0, 1, 2].map((i) => <div key={i} aria-hidden="true" className="h-[88px] animate-pulse rounded-cartao border border-loja-linha bg-loja-cartao" />)}
        {mostrados.map((p) => (
          <CartaoDoPedido
            key={p.id}
            pedido={p}
            aberto={abertos.has(p.id)}
            aoAlternar={() => alternar(p.id)}
            assumir={filtro === 'sem'}
            comissao={comissaoPorCodigo.get(p.codigo) ?? null}
            comissaoCarregando={comissoes.carregando}
            quemAtende={sessao?.nome ?? ''}
            agora={agora}
            aoAvancar={avancar}
            aoAssumir={assumir}
            destacar={destaque === p.id}
          />
        ))}
        {!falha && !(filtro === 'sem' ? semDono.carregando : meus.carregando) && mostrados.length === 0 && (
          <div className="grid justify-items-center gap-2 rounded-cartao border border-dashed border-loja-linha-forte px-6 py-10 text-center">
            <img src={STICKERS.smiley} alt="" className="w-14" />
            <b>Nada por aqui.</b>
            <p className="max-w-sm text-sm text-loja-secundario">{TEXTO_VAZIO[filtro]}</p>
          </div>
        )}
      </div>
      {aviso}
    </div>
  )
}
