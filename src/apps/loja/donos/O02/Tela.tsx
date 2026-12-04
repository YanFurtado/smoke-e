/*
  O02 · Visão geral (prévias: smokehouse-ecommerce/design/figcraft/previas/O02_*).
  Tudo vem do banco, das mesmas tabelas de vendas do PDV (donos_visao_geral: caixa + site) e o gráfico separa a
  Loja PNZ da Loja LEM. Sem delta "vs período anterior", sem formas de pagamento e sem estoque baixo: o contrato
  ainda não devolve (pedidos no relatório).
*/
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { donosFinanceiro, donosVisaoGeral } from '@/lib/rpc'
import { numero, reais } from '@/ui'
import { CascaDonos } from '../_comum/Casca'
import { caminhosDonos } from '../_comum/caminhos'
import { listarPedidos } from '../_comum/dados'
import { PilulaTipo } from '../_comum/eventos'
import { FiltrosDonos, nomeDaLoja, textoDoPeriodo, useFiltros } from '../_comum/filtros'
import { diaSemanaCurto, horaCurta, paraNumero, percentual } from '../_comum/formato'
import { GraficoLinha, LegendaSeries } from '../_comum/graficos'
import { BarrasH, Cartao, CabecalhoDaTela, EstadoDaCarga, Kpi } from '../_comum/pecas'
import { corDaLoja } from '../_comum/cores'
import { useAoMudar } from '../_comum/mudancas'
import { useDados } from '../_comum/useDados'
import { montarSerie } from './serie'

const ORDEM_LOJAS = ['PNZ', 'LEM']

export default function VisaoGeral() {
  return (
    <CascaDonos aba="visao-geral">
      <Conteudo />
    </CascaDonos>
  )
}

function Conteudo() {
  const { loja, periodo } = useFiltros()
  const { dados, erro, carregando, recarregar } = useDados(async () => {
    const [geral, financeiro, novos] = await Promise.all([
      donosVisaoGeral({ p_loja: loja, p_periodo: periodo }),
      donosFinanceiro({ p_loja: loja, p_periodo: periodo }).catch(() => null),
      listarPedidos({ loja, situacao: 'novo' }).catch(() => null),
    ])
    return { geral, comissoes: financeiro ? paraNumero(financeiro.comissoes_a_pagar) : null, novos: novos ? novos.length : null }
  }, [loja, periodo])
  useAoMudar(['pedidos', 'comissoes'], recarregar)

  const g = dados?.geral
  const lojasDoGrafico = loja === 'ALL' ? ['PNZ', 'LEM'] : [loja]
  const serie = useMemo(() => (g ? montarSerie(g.de, g.ate, g.por_dia, lojasDoGrafico) : null), [g, loja]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <CabecalhoDaTela titulo={<>Visão <em>geral</em></>} apoio={`${nomeDaLoja(loja)} · ${textoDoPeriodo(periodo)}`} />
      <FiltrosDonos className="mb-5" />
      <EstadoDaCarga erro={erro} carregando={carregando && !g} tentar={recarregar} />
      {g && (
        <div className={carregando ? 'opacity-70 transition-opacity' : undefined}>
          <div className="mb-4 grid grid-cols-2 gap-3 tablet:grid-cols-5">
            <Kpi escuro rotulo="Faturamento" valor={reais(paraNumero(g.faturamento))} apoio="caixa e site, sem cancelados" className="col-span-2 tablet:col-span-1" />
            <Kpi rotulo="Vendas" valor={numero(paraNumero(g.vendas))} apoio="no período" />
            <Kpi rotulo="Ticket médio" valor={reais(paraNumero(g.ticket_medio))} apoio="por venda" />
            <Kpi
              rotulo="Pedidos em andamento"
              valor={numero(paraNumero(g.pedidos_abertos))}
              apoio={dados.novos === null ? 'do site' : `${dados.novos} ${dados.novos === 1 ? 'novo sem confirmação' : 'novos sem confirmação'}`}
            />
            <Kpi rotulo="Comissões a pagar" valor={dados.comissoes === null ? '—' : reais(dados.comissoes)} apoio="dos pedidos concluídos" />
          </div>

          <div className="grid gap-4 tablet:grid-cols-[3fr_2fr] tablet:items-start">
            <div className="contents tablet:grid tablet:gap-4">
              {serie && g.de !== g.ate && (
                <Cartao titulo="Faturamento por dia" rotuloId="o02-dia" lateral={<LegendaSeries series={serie.series} />} className="order-1">
                  <GraficoLinha
                    series={serie.series}
                    rotulos={serie.rotulos}
                    descricao={`Faturamento por ${serie.unidade === 'mes' ? 'mês' : 'dia'}: ${serie.series
                      .map((s) => `${s.nome} ${reais(s.valores.reduce((a, b) => a + b, 0))}`)
                      .join(', ')}`}
                  />
                </Cartao>
              )}
              {loja === 'ALL' && (
                <Cartao titulo="Comparativo das lojas" rotuloId="o02-lojas" className="order-2">
                  <ul className="grid gap-3 tablet:grid-cols-2">
                    {[...g.por_loja].sort((a, b) => ORDEM_LOJAS.indexOf(a.codigo) - ORDEM_LOJAS.indexOf(b.codigo)).map((l) => {
                      const total = paraNumero(l.total)
                      const vendas = paraNumero(l.vendas)
                      return (
                        <li key={l.codigo} className="rounded-[10px] bg-loja-campo p-4">
                          <p className="flex items-center gap-2 text-[13px] font-semibold text-loja-secundario">
                            <i aria-hidden className="size-2.5 rounded-full" style={{ background: corDaLoja(l.codigo) }} />
                            Loja {l.codigo}
                          </p>
                          <p className="mt-1 text-[24px] font-semibold leading-tight">{reais(total)}</p>
                          <p className="mt-1 text-[12.5px] text-loja-apagado">
                            {vendas} {vendas === 1 ? 'venda' : 'vendas'} · ticket {reais(vendas ? total / vendas : 0)}
                          </p>
                          <p className="mt-2 text-[12.5px] font-semibold text-loja-secundario">{percentual(total, paraNumero(g.faturamento))} do total</p>
                        </li>
                      )
                    })}
                  </ul>
                </Cartao>
              )}
              <Cartao titulo="Mais vendidos no período" rotuloId="o02-top" className="order-5">
                <BarrasH
                  vazio="Sem vendas no período."
                  itens={g.top_produtos.map((p) => ({
                    rotulo: p.descricao,
                    valor: paraNumero(p.total),
                    texto: reais(paraNumero(p.total)),
                    detalhe: `${numero(paraNumero(p.quantidade))} un.`,
                  }))}
                />
              </Cartao>
            </div>

            <div className="contents tablet:grid tablet:gap-4">
              <Cartao
                titulo="Próximos compromissos"
                rotuloId="o02-agenda"
                lateral={
                  <Link to={caminhosDonos.agenda} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline">
                    Abrir agenda
                  </Link>
                }
                className="order-3"
              >
                {g.proximos_eventos.length === 0 ? (
                  <p className="text-[13px] text-loja-apagado">Nada agendado.</p>
                ) : (
                  <ul className="grid gap-2">
                    {g.proximos_eventos.map((e) => (
                      <li key={e.id} className="grid grid-cols-[48px_1fr] gap-3 rounded-[10px] bg-loja-campo px-3 py-2.5">
                        <span className="text-[13px] font-bold">{horaCurta(e.hora) ?? 'Dia todo'}</span>
                        <span className="min-w-0">
                          <b className="block text-[14px] font-semibold leading-snug">{e.titulo}</b>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-loja-apagado">
                            <PilulaTipo tipo={e.tipo} />
                            {diaSemanaCurto(e.data)}
                            {e.responsavel ? ` · ${e.responsavel}` : ''}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo="Canal de venda" rotuloId="o02-canal" className="order-6">
                <CanalDeVenda porOrigem={g.por_origem} total={paraNumero(g.faturamento)} />
              </Cartao>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function CanalDeVenda({ porOrigem, total }: { porOrigem: { origem: string; total: number; vendas: number }[]; total: number }) {
  const soma = (origem: string) => porOrigem.filter((o) => o.origem === origem).reduce((a, o) => a + paraNumero(o.total), 0)
  const site = soma('site')
  const caixa = soma('caixa')
  const base = site + caixa || total || 1
  const linhas = [
    { rotulo: 'Site e link', valor: site, cor: '#0e0f0d' },
    { rotulo: 'Balcão (caixa)', valor: caixa, cor: '#c9c6bc' },
  ]
  return (
    <>
      <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-loja-campo">
        {linhas.map((l) => (
          <div key={l.rotulo} style={{ width: `${(l.valor / base) * 100}%`, background: l.cor }} />
        ))}
      </div>
      <ul className="mt-4 grid gap-2 text-[13.5px]">
        {linhas.map((l) => (
          <li key={l.rotulo} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <i aria-hidden className="size-2.5 rounded-sm" style={{ background: l.cor }} />
              {l.rotulo}
            </span>
            <span>
              <b className="font-semibold">{reais(l.valor)}</b>
              <small className="ml-2 text-[12px] text-loja-apagado">{percentual(l.valor, base)}</small>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
