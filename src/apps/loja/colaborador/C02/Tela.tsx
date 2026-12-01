/*
  C02 · Início da área do colaborador (prévias: smokehouse-ecommerce/design/figcraft/previas/C02_*).
  Resumo do mês: vendas e ticket médio (pedidos concluídos), comissão a receber, pedidos em andamento, meta,
  gráfico de 14 dias, o que precisa de atenção, tarefas dos donos, estoque baixo e o link de venda.
  Tudo vem do servidor (colaborador_inicio, _pedidos, _estoque e _comissoes); as contas daqui só somam o que veio.
  O ranking da loja da prévia fica de fora: nenhuma RPC devolve as vendas dos colegas (pedido no relatório).
*/
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { numero, reais } from '@/ui'
import { BotaoLoja } from '@/ui/loja'
import { useAvisoRapido } from '../_comum/AvisoRapido'
import { ErroDeCarga, Indicador, Painel, TituloDaTela } from '../_comum/Blocos'
import { Casca } from '../_comum/Casca'
import { caminhoColaborador } from '../_comum/caminhos'
import { ajustarCache, chavesDeDados, invalidar, textoDoErro, useComissoes, useEstoque, useInicio, usePedidos, type ColaboradorInicio } from '../_comum/dados'
import { ordemDeUrgencia, pedeAtencao, situacaoDoEstoque } from '../_comum/estoque'
import { agoraDoServidor, nomeDoMes, quando, saudacao, ultimosDias } from '../_comum/formato'
import { copiarTexto, linkDeVenda } from '../_comum/link'
import { Pilula, PilulaDaSituacao } from '../_comum/Pilula'
import { colaboradorTarefa } from '@/lib/rpc'
import { tratarErroDeSessao, useSessaoColaborador } from '../_comum/sessao'
import { GraficoDeVendas } from './Grafico'
import { concluidosDoMes, emAndamentoRecentes, ticketMedio, vendasPorDia } from './resumo'


const pluralizar = (n: number, um: string, varios: string) => (n === 1 ? um : varios)

export default function Inicio() {
  return (
    <Casca aba="inicio">
      <Conteudo />
    </Casca>
  )
}

function Conteudo() {
  const sessao = useSessaoColaborador()
  const inicio = useInicio()
  const pedidos = usePedidos('todos')
  const estoque = useEstoque()
  const comissoes = useComissoes()
  const { aviso, avisar } = useAvisoRapido()
  const [tarefaEmEnvio, setTarefaEmEnvio] = useState<string | null>(null)

  const agora = agoraDoServidor()
  const dados = inicio.dados
  const lista = pedidos.dados
  const falhas = [inicio, pedidos, estoque, comissoes].filter((c) => c.erro && c.dados === undefined)

  const mes = lista ? ticketMedio(lista, agora) : null
  const concluidos = lista ? concluidosDoMes(lista, agora).length : null
  const novos = lista?.filter((p) => p.situacao === 'novo').length ?? null
  const andamento = lista ? emAndamentoRecentes(lista) : []
  const semDono = dados?.pedidos_sem_dono ?? 0
  const pontos = lista ? vendasPorDia(lista, ultimosDias(14, agora)) : null
  const baixos = (estoque.dados ?? [])
    .filter((p) => pedeAtencao(situacaoDoEstoque(p)))
    .sort(ordemDeUrgencia)
    .slice(0, 5)

  const vendido = dados?.vendido_mes ?? 0
  const meta = dados?.colaborador.meta_mensal ?? 0
  const pct = meta > 0 ? Math.min(100, Math.round((vendido / meta) * 100)) : 0
  const taxa = comissoes.dados?.taxa_pct

  function recarregarFalhas() {
    falhas.forEach((c) => void c.recarregar())
  }

  async function alternarTarefa(id: string, feita: boolean) {
    if (!sessao || tarefaEmEnvio) return
    setTarefaEmEnvio(id)
    const marcar = (valor: boolean) => (d: ColaboradorInicio) => ({ ...d, tarefas: d.tarefas.map((t) => (t.id === id ? { ...t, feita: valor } : t)) })
    ajustarCache(sessao.token, chavesDeDados.inicio, marcar(feita))
    try {
      await colaboradorTarefa({ p_sessao: sessao.token, p_tarefa_id: id, p_feita: feita })
      invalidar(chavesDeDados.inicio)
    } catch (e) {
      tratarErroDeSessao(e)
      ajustarCache(sessao.token, chavesDeDados.inicio, marcar(!feita))
      avisar(textoDoErro(e, 'Não foi possível salvar a tarefa. Tente de novo'), true)
    } finally {
      setTarefaEmEnvio(null)
    }
  }

  async function copiarLink() {
    if (!sessao) return
    const ok = await copiarTexto(linkDeVenda(sessao.sigla, sessao.slug))
    avisar(ok ? 'Link copiado' : 'Não foi possível copiar. Abra a aba Meu link e copie de lá', !ok)
  }

  return (
    <div data-tela="C02">
      <TituloDaTela
        id="c02-titulo"
        subtitulo={`Seu resumo de ${nomeDoMes(agora)} na loja ${sessao?.sigla.toUpperCase() ?? ''}`}
      >
        {saudacao(agora)}, <em>{dados?.colaborador.nome ?? sessao?.nome}</em>
      </TituloDaTela>

      {falhas.length > 0 && (
        <div className="mt-5">
          <ErroDeCarga texto={textoDoErro(falhas[0].erro)} aoTentar={recarregarFalhas} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-4">
        <Indicador
          escuro
          rotulo="Vendas no mês"
          valor={reais(vendido)}
          detalhe={concluidos == null ? undefined : `${concluidos} ${pluralizar(concluidos, 'pedido concluído', 'pedidos concluídos')}`}
          carregando={!dados}
        />
        <Indicador
          rotulo="Comissão a receber"
          valor={reais(comissoes.dados?.a_receber ?? 0)}
          detalhe={taxa == null ? undefined : `${numero(taxa, taxa % 1 ? 2 : 0)}% sobre pedidos concluídos`}
          carregando={!comissoes.dados}
        />
        <Indicador
          rotulo="Pedidos em andamento"
          valor={String(dados?.pedidos_ativos ?? 0)}
          detalhe={novos == null ? undefined : novos === 0 ? 'Nenhum pedido novo' : `${novos} ${pluralizar(novos, 'novo aguardando você', 'novos aguardando você')}`}
          carregando={!dados}
        />
        <Indicador rotulo="Ticket médio" valor={reais(mes?.ticket ?? 0)} detalhe="no mês" carregando={!mes} />
      </div>

      <div className="mt-4 grid gap-4 tablet:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="contents tablet:grid tablet:content-start tablet:gap-4">
          <Painel titulo={<>Meta do mês</>} acao={meta > 0 ? <span className="text-[13px] font-semibold text-loja-secundario">{pct}%</span> : undefined} className="order-2 tablet:order-none">
            {meta > 0 ? (
              <>
                <div role="progressbar" aria-label="Meta do mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-loja-campo">
                  <div className="h-full rounded-full bg-loja-verde transition-[width] duration-700 ease-padrao" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-3 flex flex-wrap justify-between gap-x-4 text-[13px] text-loja-secundario">
                  <span>
                    <b className="text-loja-texto">{reais(vendido)}</b> de {reais(meta)}
                  </span>
                  <span>{vendido >= meta ? 'Meta batida!' : `Faltam ${reais(meta - vendido)}`}</span>
                </p>
              </>
            ) : (
              <p className="text-sm text-loja-secundario">{dados ? 'Os donos ainda não definiram a sua meta do mês.' : 'Carregando…'}</p>
            )}
          </Painel>

          <Painel titulo="Vendas dos últimos 14 dias" className="order-3 tablet:order-none">
            {pontos ? <GraficoDeVendas pontos={pontos} /> : <div aria-hidden="true" className="h-40 animate-pulse rounded bg-loja-campo" />}
          </Painel>

          <Painel
            titulo="Precisam de você"
            acao={
              <Link to={caminhoColaborador.pedidos} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline">
                Ver pedidos
              </Link>
            }
            className="order-1 tablet:order-none"
          >
            <ul className="grid gap-2">
              {semDono > 0 && (
                <li>
                  <Link to={`${caminhoColaborador.pedidos}?filtro=sem`} className="flex items-center justify-between gap-3 rounded-controle bg-loja-fundo px-3.5 py-3 hover:bg-loja-campo">
                    <span className="min-w-0">
                      <b className="block text-sm">
                        {semDono} {pluralizar(semDono, 'pedido da loja sem atendente', 'pedidos da loja sem atendente')}
                      </b>
                      <small className="text-xs text-loja-apagado">Assuma para atender e ganhar a comissão</small>
                    </span>
                    <Pilula tom="amarelo">Novo</Pilula>
                  </Link>
                </li>
              )}
              {andamento.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`${caminhoColaborador.pedidos}?pedido=${encodeURIComponent(p.codigo)}`}
                    className="flex items-center justify-between gap-3 rounded-controle bg-loja-fundo px-3.5 py-3 hover:bg-loja-campo"
                  >
                    <span className="min-w-0">
                      <b className="block truncate text-sm">
                        {p.codigo} · {p.cliente_nome}
                      </b>
                      <small className="text-xs text-loja-apagado">
                        {quando(p.criado_em, agora)} · {p.tipo_entrega === 'entrega' ? 'Entrega' : 'Retirada'} · {reais(p.total)}
                      </small>
                    </span>
                    <PilulaDaSituacao situacao={p.situacao} />
                  </Link>
                </li>
              ))}
            </ul>
            {semDono === 0 && andamento.length === 0 && (
              <p className="text-sm text-loja-secundario">{lista ? 'Nenhum pedido em andamento. Compartilhe seu link para vender mais.' : 'Carregando…'}</p>
            )}
          </Painel>
        </div>

        <div className="contents tablet:grid tablet:content-start tablet:gap-4">
          <Painel
            titulo="Suas tarefas"
            acao={<span className="text-xs text-loja-apagado">enviadas pelos donos</span>}
            className="order-4 tablet:order-none"
          >
            {dados && dados.tarefas.length > 0 ? (
              <ul className="grid gap-2">
                {dados.tarefas.map((t) => (
                  <li key={t.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-controle bg-loja-fundo px-3.5 py-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={t.feita}
                        disabled={tarefaEmEnvio === t.id}
                        onChange={(e) => void alternarTarefa(t.id, e.target.checked)}
                        className="size-5 shrink-0 accent-loja-verde-botao"
                      />
                      <span className={t.feita ? 'text-loja-apagado line-through' : undefined}>{t.texto}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-loja-secundario">{dados ? 'Nenhuma tarefa por enquanto.' : 'Carregando…'}</p>
            )}
          </Painel>

          <Painel
            titulo="Estoque baixo"
            acao={
              <Link to={caminhoColaborador.estoque} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline">
                Ver estoque
              </Link>
            }
            className="order-5 tablet:order-none"
          >
            {estoque.dados ? (
              baixos.length > 0 ? (
                <ul className="grid gap-2">
                  {baixos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 rounded-controle bg-loja-fundo px-3.5 py-3">
                      <span className="min-w-0">
                        <b className="block text-sm leading-5">{p.descricao}</b>
                        <small className="text-xs text-loja-apagado">{p.categoria}</small>
                      </span>
                      {p.disponivel <= 0 ? <Pilula tom="vermelho">Esgotado</Pilula> : <Pilula tom="amarelo">{p.disponivel} un.</Pilula>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-loja-secundario">Tudo abastecido.</p>
              )
            ) : (
              <p className="text-sm text-loja-secundario">Carregando…</p>
            )}
          </Painel>

          <section className="order-6 min-w-0 rounded-cartao bg-loja-verde-botao p-4 text-white tablet:order-none tablet:p-5" aria-labelledby="c02-link">
            <h2 id="c02-link" className="text-[15px] font-bold leading-6">
              Seu link de venda
            </h2>
            <p className="mt-2 text-[13px] leading-5 text-white/90">Cada pedido feito pelo seu link conta para a sua meta e gera comissão.</p>
            <BotaoLoja variante="amarelo" tamanho="compacto" icone="link" className="mt-3" onClick={() => void copiarLink()}>
              Copiar meu link
            </BotaoLoja>
          </section>
        </div>
      </div>
      {aviso}
    </div>
  )
}

