/*
  O07 · Agenda (prévias: smokehouse-ecommerce/design/figcraft/previas/O07_*). O mês em grade, os compromissos do dia
  escolhido e o formulário de novo compromisso. Tudo do donos_agenda; gravar é por salvar_evento_agenda e
  excluir_evento_agenda (as duas pedem loja.painel, a mesma de abrir a tela). Hoje é a data da hora do servidor.
  Quem enxerga uma loja só vê os compromissos dela e os das duas lojas, e só agenda para ela.
  Ficou de fora: editar um compromisso (a RPC aceita, a prévia não tem).
*/
import { useMemo, useState } from 'react'
import { useSessao } from '@/lib/sessao'
import { CascaDonos } from '../_comum/Casca'
import { FiltrosDonos, useFiltros } from '../_comum/filtros'
import { CabecalhoDaTela, EstadoDaCarga } from '../_comum/pecas'
import { useDados } from '../_comum/useDados'
import { agruparPorDia, gradeDoMes, lerAgenda, somarMeses, type DadosCompromisso } from './agenda'
import { Calendario } from './Calendario'
import { DiaSelecionado } from './DiaSelecionado'
import { useHoje } from './hoje'
import { NovoCompromisso } from './NovoCompromisso'

export default function Agenda() {
  return (
    <CascaDonos aba="agenda">
      <Conteudo />
    </CascaDonos>
  )
}

function Conteudo() {
  const { loja } = useFiltros()
  const { sessao } = useSessao()
  const lojas = sessao?.lojas ?? []
  const umaLoja = lojas.length === 1 ? lojas[0] : null
  /** PNZ, LEM ou ALL: o que se pede ao banco e o que o formulário oferece de início. */
  const escopo = umaLoja ? umaLoja.sigla : loja
  const opcoesLoja = useMemo(
    () => (umaLoja ? [{ valor: umaLoja.sigla, rotulo: umaLoja.sigla }] : [{ valor: 'ALL', rotulo: 'Duas lojas' }, ...lojas.map((l) => ({ valor: l.sigla, rotulo: l.sigla }))]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lojas.map((l) => l.sigla).join(',')],
  )

  const { hoje, erro: erroHoje, tentar: tentarHoje } = useHoje()
  /** Mês e dia que a pessoa escolheu; sem escolha, o de hoje. */
  const [escolha, setEscolha] = useState<{ mes: string; dia: string } | null>(null)
  const dia = escolha?.dia ?? hoje
  const mes = escolha?.mes ?? hoje?.slice(0, 7) ?? null
  const grade = useMemo(() => (mes ? gradeDoMes(mes) : null), [mes])
  const chave = grade ? `${grade.de}|${grade.ate}|${escopo}` : null

  const { dados, erro, carregando, recarregar } = useDados(async () => {
    if (!grade || !chave) return null
    return { chave, itens: await lerAgenda(grade.de, grade.ate, escopo) }
  }, [chave])

  // só vale o que foi lido para este mês e esta loja: de outro mês, o dia sem marca enganaria
  const lido = dados && dados.chave === chave ? dados : null
  const porDia = useMemo(() => (lido ? agruparPorDia(lido.itens) : null), [lido])

  function mudarMes(passo: -1 | 1) {
    if (!mes) return
    const novo = somarMeses(mes, passo)
    // o dia escolhido sempre cai dentro do mês à vista: hoje, se o mês for o de hoje, senão o dia 1
    setEscolha({ mes: novo, dia: hoje && hoje.startsWith(`${novo}-`) ? hoje : `${novo}-01` })
  }

  function agendou(d: DadosCompromisso) {
    setEscolha({ mes: d.data.slice(0, 7), dia: d.data })
    recarregar()
  }

  return (
    <>
      <CabecalhoDaTela titulo="Agenda" apoio="Captações, fornecedores, reuniões, pagamentos e escala das lojas" />
      <FiltrosDonos periodo={false} className="mb-5" />
      {erroHoje ? (
        <EstadoDaCarga erro={`Não foi possível ler a data do servidor. ${erroHoje}`} carregando={false} tentar={tentarHoje} />
      ) : (
        <EstadoDaCarga erro={erro} carregando={(carregando && !lido) || !mes} tentar={recarregar} />
      )}
      {mes && dia && (
        <div className="grid gap-4 computador:grid-cols-[3fr_2fr] computador:items-start">
          <Calendario
            mes={mes}
            hoje={hoje}
            selecionado={dia}
            porDia={porDia}
            atualizando={carregando && !!lido}
            aoEscolher={(d) => setEscolha({ mes: d.slice(0, 7), dia: d })}
            aoMudarMes={mudarMes}
            aoHoje={() => setEscolha(null)}
          />
          <div className="grid gap-4 tablet:grid-cols-2 tablet:items-start computador:grid-cols-1">
            <DiaSelecionado dia={dia} itens={porDia ? (porDia.get(dia) ?? []) : null} motivo={erro} escopo={escopo} aoMudar={recarregar} />
            <NovoCompromisso diaEscolhido={dia} lojaInicial={escopo} opcoesLoja={opcoesLoja} aoAgendar={agendou} />
          </div>
        </div>
      )}
    </>
  )
}
