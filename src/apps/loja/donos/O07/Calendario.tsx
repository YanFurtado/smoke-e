/*
  O grid do mês (O07): domingo a sábado, o dia escolhido em preto e o de hoje (data do servidor) com borda verde.
  Computador e tablet mostram até duas etiquetas por dia ("08:30 Reunião de equipe") e "+N mais"; no celular, pontos
  coloridos do tipo de cada compromisso. Sem os compromissos lidos (carregando ou erro), as datas aparecem e os dias
  ficam sem marca nenhuma: dia sem marca só quer dizer "nada agendado" quando a leitura deu certo.
*/
import { useId } from 'react'
import { cx, Icone } from '@/ui'
import { TituloPincel } from '@/ui/loja'
import { dadosDoTipo, TIPOS_EVENTO } from '../_comum/eventos'
import { diaLongo, horaCurta, mesAno } from '../_comum/formato'
import { gradeDoMes, type Compromisso } from './agenda'

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

interface Props {
  /** 'AAAA-MM'. */
  mes: string
  hoje: string | null
  selecionado: string | null
  /** Compromissos por dia; null quando ainda não foram lidos (ou a leitura falhou). */
  porDia: Map<string, Compromisso[]> | null
  atualizando: boolean
  aoEscolher: (dia: string) => void
  aoMudarMes: (passo: -1 | 1) => void
  aoHoje: () => void
}

const textoDoDia = (dia: string, n: number | null) =>
  `${diaLongo(dia)}${n === null ? '' : n === 0 ? ', sem compromissos' : n === 1 ? ', 1 compromisso' : `, ${n} compromissos`}`

export function Calendario({ mes, hoje, selecionado, porDia, atualizando, aoEscolher, aoMudarMes, aoHoje }: Props) {
  const idTitulo = useId()
  const grade = gradeDoMes(mes)
  const partes = mesAno(`${mes}-01`).split(' ')
  const ano = partes.pop()
  return (
    <section aria-labelledby={idTitulo} className={cx('rounded-[14px] border border-loja-linha bg-loja-cartao p-4 tablet:p-5', atualizando && 'opacity-80 transition-opacity')}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 tablet:mb-5">
        <TituloPincel como="h2" tamanho="folha" className="text-[26px]! tablet:text-[30px]!">
          <span id={idTitulo}>
            {partes.join(' ')} <em>{ano}</em>
          </span>
        </TituloPincel>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => aoMudarMes(-1)} aria-label="Mês anterior" className={botaoRedondo}>
            <Icone nome="seta-esquerda" tamanho={20} />
          </button>
          <button type="button" onClick={aoHoje} disabled={!hoje} className="h-11 rounded-full border border-loja-linha-forte bg-loja-cartao px-5 text-[14px] font-semibold transition-colors hover:bg-loja-campo disabled:opacity-50">
            Hoje
          </button>
          <button type="button" onClick={() => aoMudarMes(1)} aria-label="Próximo mês" className={botaoRedondo}>
            <Icone nome="seta-direita" tamanho={20} />
          </button>
        </div>
      </div>

      <div role="group" aria-label={`Dias de ${mesAno(`${mes}-01`)}`} className="grid grid-cols-7 gap-1 tablet:gap-1.5">
        {SEMANA.map((d) => (
          <span key={d} aria-hidden className="pb-1 text-center text-[12px] font-semibold text-loja-secundario">
            {d}
          </span>
        ))}
        {grade.celulas.map(({ dia, doMes }) => {
          const itens = porDia ? (porDia.get(dia) ?? []) : []
          const escolhido = dia === selecionado
          const ehHoje = dia === hoje
          return (
            <button
              key={dia}
              type="button"
              onClick={() => aoEscolher(dia)}
              aria-pressed={escolhido}
              aria-current={ehHoje ? 'date' : undefined}
              aria-label={textoDoDia(dia, porDia ? itens.length : null)}
              className={cx(
                'flex min-h-[54px] min-w-0 flex-col items-start gap-1 rounded-[9px] border p-1.5 text-left transition-colors tablet:min-h-[80px] tablet:p-1.5 computador:p-2',
                escolhido ? 'border-loja-preto bg-loja-preto text-white' : 'border-loja-linha bg-loja-cartao text-loja-texto hover:border-loja-linha-forte',
                ehHoje && 'border-2 border-loja-verde-botao',
                !doMes && !escolhido && 'opacity-45',
              )}
            >
              <span className="text-[13px] font-bold leading-none">{Number(dia.slice(8))}</span>
              {itens.length > 0 && (
                <>
                  <span aria-hidden className="flex flex-wrap gap-1 tablet:hidden">
                    {itens.slice(0, 3).map((e) => (
                      <i key={e.id} className="size-1.5 rounded-full" style={{ background: dadosDoTipo(e.tipo).ponto }} />
                    ))}
                  </span>
                  <span aria-hidden className="hidden w-full min-w-0 flex-col gap-1 tablet:flex">
                    {itens.slice(0, 2).map((e) => {
                      const t = dadosDoTipo(e.tipo)
                      return (
                        <span key={e.id} className="block truncate rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold leading-snug" style={{ color: t.texto, background: t.fundo }}>
                          {e.hora ? `${horaCurta(e.hora)} ` : ''}
                          {e.titulo}
                        </span>
                      )
                    })}
                    {itens.length > 2 && <span className={cx('text-[11px]', escolhido ? 'text-white/80' : 'text-loja-apagado')}>+{itens.length - 2} mais</span>}
                  </span>
                </>
              )}
            </button>
          )
        })}
      </div>

      <ul aria-label="Tipos de compromisso" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[12.5px] text-loja-secundario">
        {TIPOS_EVENTO.map((t) => (
          <li key={t.valor} className="inline-flex items-center gap-1.5">
            <i aria-hidden className="size-2.5 rounded-full" style={{ background: t.ponto }} />
            {t.rotulo}
          </li>
        ))}
      </ul>
    </section>
  )
}

const botaoRedondo = 'grid size-11 place-items-center rounded-full border border-loja-linha-forte bg-loja-cartao transition-colors hover:bg-loja-campo'
