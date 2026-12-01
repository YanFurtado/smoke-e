/*
  O04 · Pedidos do site (prévias: smokehouse-ecommerce/design/figcraft/previas/O04_*).
  Lista de pedidos_site pelo donosPedidos (loja, situação ou "em andamento", busca por código ou cliente); o período e o
  colaborador filtram na tela. Pedido novo e mudança de situação chegam pelo tempo real. Abrir um pedido (O05) leva a
  /loja/donos/pedidos/<id>, que é esta mesma lista com o pedido por cima.
  O período só vale para o que já terminou: em andamento aparece de qualquer data (não esconde pedido parado).
*/
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { cx, reais, useTamanho } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { CascaDonos } from '../_comum/Casca'
import { caminhosDonos } from '../_comum/caminhos'
import { listarPedidos, type PedidoSite } from '../_comum/dados'
import { FiltrosDonos, nomeDaLoja, textoDoPeriodo, useFiltros, useParametrosUrl, type PeriodoFiltro } from '../_comum/filtros'
import { dataLocal, intervaloDoPeriodo, quando } from '../_comum/formato'
import { useAoMudar } from '../_comum/mudancas'
import { CabecalhoDaTela, EstadoDaCarga, SelecaoLoja } from '../_comum/pecas'
import { EM_ANDAMENTO, nomeDoCanal, SITUACOES, SituacaoDoPedido } from '../_comum/situacao'
import { useAgora } from '../_comum/useAgora'
import { useDados } from '../_comum/useDados'

const POR_PAGINA = 20
const SEM_ATENDENTE = '-'

/** O período recorta só o que já terminou; pedido em andamento aparece sempre. */
export function noPeriodo(p: PedidoSite, periodo: PeriodoFiltro, hoje: string | null): boolean {
  if (!hoje || EM_ANDAMENTO.includes(p.situacao)) return true
  const { de, ate } = intervaloDoPeriodo(periodo, hoje)
  const dia = dataLocal(p.criado_em)
  return dia >= de && dia <= ate
}

export function filtrarNaTela(lista: PedidoSite[], periodo: PeriodoFiltro, hoje: string | null, colaborador: string): PedidoSite[] {
  return lista
    .filter((p) => noPeriodo(p, periodo, hoje))
    .filter((p) => (colaborador === '' ? true : colaborador === SEM_ATENDENTE ? !p.colaborador_id : p.colaborador_id === colaborador))
}

export default function Pedidos() {
  return <ListaDePedidos />
}

/** A lista do O04. O05 usa esta mesma lista com o pedido aberto por cima (`aberto`). */
export function ListaDePedidos({ aberto }: { aberto?: ReactNode }) {
  return (
    <CascaDonos aba="pedidos">
      <Conteudo aberto={aberto} />
      {aberto}
    </CascaDonos>
  )
}

function Conteudo({ aberto }: { aberto?: ReactNode }) {
  const { loja, periodo } = useFiltros()
  const { params, mudar } = useParametrosUrl()
  const local = useLocation()
  const celular = useTamanho() === 'celular'
  const agora = useAgora()
  const hoje = agora ? dataLocal(agora) : null

  const situacao = params.get('situacao') ?? ''
  const busca = params.get('q') ?? ''
  const colaborador = params.get('colab') ?? ''
  const [texto, setTexto] = useState(busca)
  const [limite, setLimite] = useState(POR_PAGINA)

  // a busca só vai para o banco depois de uma pausa na digitação
  useEffect(() => {
    if (texto.trim() === busca) return
    const t = setTimeout(() => mudar('q', texto.trim() || null), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, busca])
  useEffect(() => setLimite(POR_PAGINA), [loja, periodo, situacao, busca, colaborador])

  const { dados, erro, carregando, recarregar } = useDados(() => listarPedidos({ loja, situacao: situacao || undefined, busca }), [loja, situacao, busca])
  useAoMudar(['pedidos'], recarregar)

  const lista = dados ?? []
  const filtrados = useMemo(() => filtrarNaTela(lista, periodo, hoje, colaborador), [lista, periodo, hoje, colaborador])
  const vendido = filtrados.filter((p) => p.situacao !== 'cancelado').reduce((a, p) => a + Number(p.total), 0)
  const visiveis = filtrados.slice(0, limite)

  const colaboradores = useMemo(() => {
    const mapa = new Map<string, string>()
    for (const p of lista) if (p.colaborador_id && p.colaborador) mapa.set(p.colaborador_id, p.colaborador)
    if (colaborador && colaborador !== SEM_ATENDENTE && !mapa.has(colaborador)) mapa.set(colaborador, 'Colaborador')
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  }, [lista, colaborador])

  const apoio = dados
    ? `${filtrados.length} ${filtrados.length === 1 ? 'pedido' : 'pedidos'} · ${reais(vendido)} em vendas`
    : `${nomeDaLoja(loja)} · ${textoDoPeriodo(periodo)}`
  const linkDoPedido = (id: string) => ({ pathname: caminhosDonos.pedido(id), search: local.search })

  return (
    <div>
      <CabecalhoDaTela titulo="Pedidos" apoio={apoio} />
      <FiltrosDonos className="mb-4" />
      <div className="mb-4 grid gap-3 tablet:grid-cols-[1fr_220px_240px]">
        <CampoLoja
          type="search"
          icone="busca"
          aria-label="Buscar pedidos"
          placeholder="Buscar por número ou cliente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="[&_input]:pl-11"
        />
        <div className="grid grid-cols-2 gap-3 tablet:contents">
          <SelecaoLoja
            rotulo="Situação"
            valor={situacao}
            aoMudar={(v) => mudar('situacao', v || null)}
            opcoes={[
              { valor: '', rotulo: celular ? 'Todos status' : 'Todos os status' },
              { valor: 'ativos', rotulo: 'Em andamento' },
              ...SITUACOES.map((s) => ({ valor: s.valor, rotulo: s.rotulo })),
            ]}
          />
          <SelecaoLoja
            rotulo="Colaborador"
            valor={colaborador}
            aoMudar={(v) => mudar('colab', v || null)}
            opcoes={[
              { valor: '', rotulo: celular ? 'Todos colab.' : 'Todos os colaboradores' },
              ...colaboradores.map(([id, nome]) => ({ valor: id, rotulo: nome })),
              { valor: SEM_ATENDENTE, rotulo: 'Sem atendente' },
            ]}
          />
        </div>
      </div>

      <EstadoDaCarga erro={erro} carregando={carregando && !dados} tentar={recarregar} />

      {dados && (
        <div className={cx(carregando && 'opacity-70 transition-opacity')}>
          {filtrados.length === 0 ? (
            <p className="rounded-[14px] border border-loja-linha bg-loja-cartao px-4 py-10 text-center text-[14px] text-loja-apagado">Nenhum pedido com esses filtros.</p>
          ) : celular ? (
            <ul className="divide-y divide-loja-linha overflow-hidden rounded-[14px] border border-loja-linha bg-loja-cartao">
              {visiveis.map((p) => (
                <li key={p.id}>
                  <Link to={linkDoPedido(p.id)} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-3.5 hover:bg-loja-fundo" aria-label={`Abrir o pedido ${p.codigo}, ${p.cliente_nome}`}>
                    <span className="min-w-0 truncate">
                      <b className="font-semibold">{p.codigo}</b> <span className="text-loja-secundario">{p.cliente_nome}</span>
                    </span>
                    <b className="text-right font-semibold">{reais(Number(p.total))}</b>
                    <span className="min-w-0 truncate text-[12.5px] text-loja-apagado">
                      {quando(p.criado_em, agora)} · {nomeDoCanal(p.origem)} ·{' '}
                      {p.colaborador ?? <b className="font-semibold text-loja-erro">Sem atendente</b>}
                    </span>
                    <span className="text-right text-[13px] text-loja-secundario">
                      <SituacaoDoPedido situacao={p.situacao} curta />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-loja-linha bg-loja-cartao">
              <table className="w-full min-w-[760px] text-left text-[14px]">
                <caption className="sr-only">Pedidos do site</caption>
                <thead>
                  <tr className="text-[13px] text-loja-apagado">
                    {['Pedido', 'Data', 'Loja', 'Cliente', 'Colaborador', 'Canal'].map((c) => (
                      <th key={c} scope="col" className="px-4 py-3 font-normal first:pl-5">
                        {c}
                      </th>
                    ))}
                    <th scope="col" className="px-4 py-3 text-right font-normal">
                      Total
                    </th>
                    <th scope="col" className="py-3 pl-4 pr-5 font-normal">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((p) => (
                    <tr key={p.id} className="border-t border-loja-linha hover:bg-loja-fundo">
                      <td className="py-3 pl-5 pr-4">
                        <Link to={linkDoPedido(p.id)} className="font-semibold text-loja-texto underline-offset-4 hover:underline focus-visible:underline">
                          {p.codigo}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-loja-secundario">{quando(p.criado_em, agora)}</td>
                      <td className="px-4 py-3 text-loja-secundario">{p.loja}</td>
                      <td className="px-4 py-3">{p.cliente_nome}</td>
                      <td className="px-4 py-3">{p.colaborador ?? <span className="text-loja-erro">Sem atendente</span>}</td>
                      <td className="px-4 py-3 text-loja-secundario">{nomeDoCanal(p.origem)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{reais(Number(p.total))}</td>
                      <td className="py-3 pl-4 pr-5">
                        <SituacaoDoPedido situacao={p.situacao} curta />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {filtrados.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="text-[13px] text-loja-secundario">
                Mostrando {visiveis.length} de {filtrados.length} {filtrados.length === 1 ? 'pedido' : 'pedidos'}
              </p>
              {visiveis.length < filtrados.length && (
                <BotaoLoja variante="contorno" className="max-tablet:w-full" onClick={() => setLimite((l) => l + POR_PAGINA)}>
                  Carregar mais pedidos
                </BotaoLoja>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
