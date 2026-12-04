/*
  O06 · Equipe (prévias: smokehouse-ecommerce/design/figcraft/previas/O06_*). Cada colaborador com vendido, pedidos e
  comissão do período, meta do mês, comissão a pagar e tarefas, tudo do donos_equipe. Gravar (novo colaborador, editar,
  meta, pagar comissão, tarefas) é pelas RPCs salvar_colaborador, salvar_tarefa e pagar_comissoes, só para quem tem
  loja.equipe. Ficaram de fora porque o banco não devolve: ticket médio, "já pago" e quantos pedidos compõem a comissão
  (pedidos no relatório). O PIN não aparece: o banco só guarda o hash.
*/
import { useMemo, useState } from 'react'
import { useSessao } from '@/lib/sessao'
import { Icone } from '@/ui'
import { BotaoLoja } from '@/ui/loja'
import { CascaDonos } from '../_comum/Casca'
import { PERMISSAO } from '../_comum/acesso'
import { FiltrosDonos, useFiltros } from '../_comum/filtros'
import { useAoMudar } from '../_comum/mudancas'
import { CabecalhoDaTela, EstadoDaCarga } from '../_comum/pecas'
import type { ColaboradorEquipe } from '../_comum/dados'
import { useDados } from '../_comum/useDados'
import { CartaoColaborador } from './CartaoColaborador'
import { FormColaborador } from './FormColaborador'
import { lerEquipe, ordenarPorVendas } from './equipe'

type Janela = { tipo: 'novo' } | { tipo: 'editar'; colaborador: ColaboradorEquipe } | null

export default function Equipe() {
  return (
    <CascaDonos aba="equipe">
      <Conteudo />
    </CascaDonos>
  )
}

function Conteudo() {
  const { loja, periodo } = useFiltros()
  const { temPermissao } = useSessao()
  const podeGravar = temPermissao(PERMISSAO.equipe)
  const [janela, setJanela] = useState<Janela>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  // o período escolhido para vendido e pedidos; o mês inteiro para a meta (que é mensal)
  const { dados, erro, carregando, recarregar } = useDados(async () => {
    const [doPeriodo, doMes] = await Promise.all([lerEquipe(periodo), periodo === 'mes' ? null : lerEquipe('mes')])
    return { periodo, doPeriodo, doMes: doMes ?? doPeriodo }
  }, [periodo])
  useAoMudar(['equipe', 'comissoes'], recarregar)

  const lista = useMemo(() => {
    if (!dados) return []
    const mes = new Map(dados.doMes.map((c) => [c.id, c]))
    return ordenarPorVendas(dados.doPeriodo.filter((c) => loja === 'ALL' || c.loja === loja)).map((x) => ({ ...x, doMes: mes.get(x.colaborador.id) ?? x.colaborador }))
  }, [dados, loja])

  return (
    <>
      <CabecalhoDaTela
        titulo="Equipe"
        apoio="Desempenho, meta, comissão e tarefas de cada colaborador. As tarefas aparecem na área de cada um."
        acao={
          podeGravar && (
            <BotaoLoja variante="verde" tamanho="grande" onClick={() => setJanela({ tipo: 'novo' })} className="max-tablet:w-full">
              <Icone nome="mais" tamanho={18} />
              Novo colaborador
            </BotaoLoja>
          )
        }
      />
      <FiltrosDonos className="mb-2" />
      <p className="mb-5 text-[12.5px] text-loja-apagado">Vendido: pedidos concluídos no período. Pedidos: pedidos recebidos no período, de qualquer situação.</p>
      <EstadoDaCarga erro={erro} carregando={carregando && !dados} tentar={recarregar} />
      {aviso && (
        <p role="status" className="mb-4 rounded-controle bg-loja-verde/10 px-4 py-3 text-[14px] font-medium text-loja-verde-escuro">
          {aviso}
        </p>
      )}
      {dados && (!erro || dados.periodo === periodo) && (
        <div className={carregando ? 'opacity-70 transition-opacity' : undefined}>
          {lista.length === 0 ? (
            <p className="rounded-[14px] border border-loja-linha bg-loja-cartao p-6 text-center text-[14px] text-loja-secundario">
              Nenhum colaborador {loja === 'ALL' ? 'cadastrado' : `na loja ${loja}`}.
              {podeGravar && ' Use "Novo colaborador" para cadastrar o primeiro.'}
            </p>
          ) : (
            <div className="grid gap-4 tablet:grid-cols-2 computador:grid-cols-3 tablet:items-start">
              {lista.map(({ colaborador, posicao, doMes }) => (
                <CartaoColaborador
                  key={colaborador.id}
                  colaborador={colaborador}
                  doMes={doMes}
                  posicao={posicao}
                  podeGravar={podeGravar}
                  lista={dados.doPeriodo}
                  aoEditar={() => setJanela({ tipo: 'editar', colaborador })}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {janela && (
        <FormColaborador
          colaborador={janela.tipo === 'editar' ? janela.colaborador : undefined}
          lista={dados?.doPeriodo ?? []}
          lojaInicial={loja === 'ALL' ? undefined : loja}
          aoFechar={() => setJanela(null)}
          aoGravar={(texto) => {
            setJanela(null)
            setAviso(texto)
            recarregar()
          }}
          aoIncerto={recarregar}
        />
      )}
    </>
  )
}
