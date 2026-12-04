/*
  O03 · Financeiro (prévias: smokehouse-ecommerce/design/figcraft/previas/O03_*).
  Tudo do donosFinanceiro: receita das mesmas vendas do PDV, custo REAL dos produtos (não mais a margem estimada do
  protótipo), despesas = contas a pagar com vencimento no período, por categoria, e as contas a pagar em aberto.
  Pagar e lançar despesa são RPCs (pagar_conta e salvar_conta_pagar). Ficaram de fora porque o contrato ainda não
  devolve: entradas e saídas pagas, saldo de caixa, recebimentos por forma e taxas de entrega (pedidos no relatório).
*/
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { donosFinanceiro } from '@/lib/rpc'
import { useSessao } from '@/lib/sessao'
import { reais, useTamanho } from '@/ui'
import { BotaoLoja } from '@/ui/loja'
import { CascaDonos } from '../_comum/Casca'
import { PERMISSAO } from '../_comum/acesso'
import { caminhosDonos } from '../_comum/caminhos'
import { FiltrosDonos, nomeDaLoja, textoDoPeriodo, useFiltros } from '../_comum/filtros'
import { dataLocal, diaMes, diasEntre } from '../_comum/formato'
import { BarrasH, Cartao, CabecalhoDaTela, EstadoDaCarga, Kpi } from '../_comum/pecas'
import { useAoMudar } from '../_comum/mudancas'
import { useAgora } from '../_comum/useAgora'
import { useDados } from '../_comum/useDados'
import { montarDemonstrativo, validarFinanceiro } from './demonstrativo'
import { LIMITE_A_PAGAR } from './conferencia'
import { LancarDespesa } from './LancarDespesa'
import { PagarConta, type ContaAPagar } from './PagarConta'

const POR_VEZ_NO_CELULAR = 4

export default function Financeiro() {
  return (
    <CascaDonos aba="financeiro">
      <Conteudo />
    </CascaDonos>
  )
}

function Conteudo() {
  const { loja, periodo } = useFiltros()
  const { sessao, temPermissao } = useSessao()
  const celular = useTamanho() === 'celular'
  const agora = useAgora()
  const hoje = agora ? dataLocal(agora) : null
  const { dados: f, erro, carregando, recarregar } = useDados(async () => validarFinanceiro(await donosFinanceiro({ p_loja: loja, p_periodo: periodo })), [loja, periodo])
  useAoMudar(['comissoes'], recarregar)

  const [pagando, setPagando] = useState<ContaAPagar | null>(null)
  const [verTodas, setVerTodas] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 6000)
    return () => clearTimeout(t)
  }, [aviso])

  const d = useMemo(() => (f ? montarDemonstrativo(f) : null), [f])
  const lojas = sessao?.lojas ?? []
  const lojaInicial = lojas.find((l) => l.sigla === loja)?.id ?? sessao?.loja.id ?? lojas[0]?.id ?? ''
  const contas = f?.a_pagar ?? []
  const totalAPagar = contas.reduce((a, c) => a + Math.round(c.valor * 100), 0) / 100
  const visiveis = celular && !verTodas ? contas.slice(0, POR_VEZ_NO_CELULAR) : contas

  return (
    <>
      <CabecalhoDaTela titulo="Financeiro" apoio={`${nomeDaLoja(loja)} · ${textoDoPeriodo(periodo)}`} />
      <FiltrosDonos className="mb-5" />
      <EstadoDaCarga erro={erro} carregando={carregando && !f} tentar={recarregar} />
      {aviso && (
        <p role="status" className="mb-4 rounded-controle bg-loja-verde/10 px-4 py-3 text-[14px] font-medium text-loja-verde-escuro">
          {aviso}
        </p>
      )}
      {f && d && !erro && (
        <div className={carregando ? 'opacity-70 transition-opacity' : undefined}>
          <div className="mb-4 grid grid-cols-2 gap-3 tablet:grid-cols-4">
            <Kpi
              escuro
              rotulo="Resultado"
              valor={reais(d.resultado)}
              tom={d.resultado < 0 ? 'negativo' : undefined}
              apoio="depois do custo dos produtos e das despesas"
              className="col-span-2 tablet:col-span-1"
            />
            <Kpi compacto rotulo="Receita" valor={reais(d.receita)} apoio="vendas do caixa e do site" />
            <Kpi compacto rotulo="Despesas" valor={reais(d.despesas)} apoio="vencem no período" />
            <Kpi compacto rotulo="Comissões a pagar" valor={reais(d.comissoesAPagar)} apoio="de todos os pedidos concluídos" className="col-span-2 tablet:col-span-1" />
          </div>

          <div className="grid gap-4 tablet:grid-cols-[3fr_2fr] tablet:items-start">
            <div className="contents tablet:grid tablet:gap-4">
              <Cartao titulo="Despesas por categoria" rotuloId="o03-cat" lateral={reais(d.despesas)} className="order-1">
                <BarrasH
                  vazio="Sem despesas no período."
                  itens={f.despesas_por_categoria.map((c, i) => ({
                    rotulo: c.categoria,
                    valor: Number(c.total),
                    texto: reais(Number(c.total)),
                    cor: i === 0 ? '#34925e' : '#4a4c47',
                  }))}
                />
              </Cartao>
              <Cartao titulo="Demonstrativo do período" rotuloId="o03-dre" className="order-3">
                <table className="w-full text-[14px]">
                  <caption className="sr-only">Demonstrativo do período</caption>
                  <tbody>
                    <Linha rotulo="Vendas brutas" valor={reais(d.bruta)} />
                    <Linha rotulo="(−) Descontos" valor={`−${reais(d.descontos)}`} tom="neg" />
                    <Linha rotulo="Receita" valor={reais(d.receita)} destaque />
                    <Linha rotulo="(−) Custo dos produtos" nota="custo gravado em cada item vendido" valor={`−${reais(d.custo)}`} tom="neg" />
                    <Linha rotulo="Lucro bruto" valor={reais(d.lucroBruto)} destaque />
                    <Linha rotulo="(−) Despesas" nota={`${f.despesas_por_categoria.length} ${f.despesas_por_categoria.length === 1 ? 'categoria' : 'categorias'}`} valor={`−${reais(d.despesas)}`} tom="neg" />
                    <Linha rotulo="Resultado" valor={reais(d.resultado)} total negativo={d.resultado < 0} />
                  </tbody>
                </table>
                <p className="mt-3 text-[12.5px] text-loja-apagado">
                  As comissões a pagar ({reais(d.comissoesAPagar)}) não entram no resultado: o banco informa o que está em aberto hoje, de qualquer período.{' '}
                  {temPermissao(PERMISSAO.equipe) && (
                    <Link to={caminhosDonos.equipe} className="font-semibold text-loja-verde-escuro hover:underline">
                      Pagar na Equipe
                    </Link>
                  )}
                </p>
              </Cartao>
              <Cartao titulo="Lançar despesa" rotuloId="o03-lancar" className="order-4">
                <LancarDespesa
                  lojas={lojas}
                  lojaInicial={lojaInicial}
                  hoje={hoje}
                  aoLancar={(desc, conferida) => {
                    setAviso(`${desc}: lançada em contas a pagar${conferida ? ' (conferido no banco)' : ''}`)
                    recarregar()
                  }}
                />
              </Cartao>
            </div>

            <div className="contents tablet:grid tablet:gap-4">
              <Cartao
                titulo="Contas a pagar"
                rotuloId="o03-pagar"
                lateral={contas.length ? `${reais(totalAPagar)} em ${contas.length} ${contas.length === 1 ? 'conta' : 'contas'}` : undefined}
                className="order-2"
              >
                {contas.length === 0 ? (
                  <p className="text-[13px] text-loja-apagado">Nenhuma conta em aberto.</p>
                ) : (
                  <ul className="grid gap-2">
                    {visiveis.map((c) => {
                      const atraso = hoje ? diasEntre(c.vencimento, hoje) : 0
                      return (
                        <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-[10px] bg-loja-campo p-3">
                          <span className="min-w-0">
                            <b className="block text-[14px] font-semibold leading-snug">{c.descricao}</b>
                            <small className="block text-[12px] text-loja-apagado">
                              {c.categoria} · Loja {c.loja} · {atraso === 0 && hoje ? 'vence hoje' : `vence ${diaMes(c.vencimento)}`}
                            </small>
                            {atraso > 0 && <small className="block text-[12px] font-bold text-loja-erro">Atrasada há {atraso} {atraso === 1 ? 'dia' : 'dias'}</small>}
                          </span>
                          <span className="grid justify-items-end gap-1.5">
                            <b className="text-[14px] font-semibold">{reais(Number(c.valor))}</b>
                            <BotaoLoja variante="escuro" tamanho="compacto" aria-label={`Pagar ${c.descricao}, loja ${c.loja}, ${reais(Number(c.valor))}`} onClick={() => setPagando(c)}>
                              Pagar
                            </BotaoLoja>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {contas.length >= LIMITE_A_PAGAR && (
                  <p className="mt-3 text-[12.5px] text-loja-apagado">O banco mostra no máximo {LIMITE_A_PAGAR} contas, das que vencem primeiro. As outras aparecem quando estas forem pagas.</p>
                )}
                {celular && contas.length > POR_VEZ_NO_CELULAR && (
                  <BotaoLoja variante="contorno" larguraTotal className="mt-3" onClick={() => setVerTodas((v) => !v)}>
                    {verTodas ? 'Ver menos' : `Ver as ${contas.length} contas`}
                  </BotaoLoja>
                )}
              </Cartao>
            </div>
          </div>
        </div>
      )}
      {pagando && (
        <PagarConta
          conta={pagando}
          lojaId={lojas.find((l) => l.sigla === pagando.loja)?.id ?? null}
          aoFechar={() => setPagando(null)}
          aoPagar={(texto) => {
            setPagando(null)
            setAviso(texto)
            recarregar()
          }}
        />
      )}
    </>
  )
}

function Linha({
  rotulo,
  valor,
  nota,
  tom,
  destaque,
  total,
  negativo,
}: {
  rotulo: string
  valor: string
  nota?: string
  tom?: 'neg'
  destaque?: boolean
  total?: boolean
  negativo?: boolean
}) {
  return (
    <tr className={destaque ? 'bg-loja-campo font-semibold' : total ? 'border-t-2 border-loja-linha-forte font-bold' : 'border-b border-loja-linha'}>
      <th scope="row" className={`px-2.5 py-2.5 text-left ${tom === 'neg' ? 'font-normal text-loja-erro' : 'font-[inherit]'}`}>
        {rotulo}
        {nota && <small className="block text-[12px] font-normal text-loja-apagado tablet:ml-2 tablet:inline">{nota}</small>}
      </th>
      <td className={`whitespace-nowrap px-2.5 py-2.5 text-right ${tom === 'neg' || negativo ? 'text-loja-erro' : total ? 'text-loja-verde-escuro' : ''}`}>{valor}</td>
    </tr>
  )
}
