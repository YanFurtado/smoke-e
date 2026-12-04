// N05 · fila de transmissão: uma linha por NFC-e em contingência, a mais antiga primeiro, com o prazo restante na hora do servidor.
// Tablet e computador: tabela (Série · nº, Hora, Total, Prazo restante, Situação). Celular: um cartão por nota.
// O prazo é mostrado, não decidido aqui: ver regras.ts ("a confirmar" com o contador).
import { Tabela, Situacao, cx, reais, type ColunaTabela } from '@/ui'
import { horaLocal, numeroNota } from '../_comum/formato'
import type { NotaDaFila } from './dados'
import { inicioDaContingencia, prazoDaContingencia, rotuloDaSituacao, situacaoDoBanco, textoDoPrazo, type NivelPrazo, type Prazo, type SituacaoDaLinha } from './regras'

export interface FilaTransmissaoProps {
  notas: NotaDaFila[]
  /** O que cada nota respondeu NESTA tela (transmitindo, recusada, sem resposta…). Sem entrada: vale o que o banco diz. */
  situacoes?: Record<string, SituacaoDaLinha>
  /** Hora do servidor (ms). null antes da primeira resposta do banco: o prazo fica "Calculando". */
  agora: number | null
  /** Nota em destaque (a que acabou de sair em contingência). */
  destaqueId?: string
}

interface Linha {
  nota: NotaDaFila
  prazo: Prazo | null
  situacao: ReturnType<typeof rotuloDaSituacao>
  detalhe: string | null
}

const COR_PRAZO: Record<NivelPrazo | 'sem', string> = {
  folga: 'text-tinta',
  atencao: 'text-aviso',
  urgente: 'text-erro',
  vencido: 'text-erro',
  sem: 'text-secundario',
}

export function linhasDaFila(notas: NotaDaFila[], situacoes: Record<string, SituacaoDaLinha>, agora: number | null): Linha[] {
  return notas.map((nota) => {
    const prazo = prazoDaContingencia(inicioDaContingencia(nota), agora)
    const s = situacoes[nota.id] ?? situacaoDoBanco(nota)
    const detalhe = s.tipo === 'recusada' ? s.motivo : s.tipo === 'sem_resposta' || s.tipo === 'erro' ? s.motivo : null
    return { nota, prazo, situacao: rotuloDaSituacao(s, prazo), detalhe }
  })
}

const rotuloNota = (n: NotaDaFila) => `${n.serie} · ${numeroNota(n.numero)}`

export function FilaTransmissao({ notas, situacoes = {}, agora, destaqueId }: FilaTransmissaoProps) {
  const linhas = linhasDaFila(notas, situacoes, agora)

  const colunas: ColunaTabela<Linha>[] = [
    { id: 'nota', titulo: 'Série · nº', largura: '104px', mono: true, principal: true, celula: (l) => rotuloNota(l.nota) },
    { id: 'hora', titulo: 'Hora', largura: '56px', mono: true, celula: (l) => horaLocal(inicioDaContingencia(l.nota)) },
    { id: 'total', titulo: 'Total', largura: '92px', mono: true, alinhar: 'direita', celula: (l) => reais(l.nota.total) },
    {
      id: 'prazo',
      titulo: 'Prazo restante',
      largura: '128px',
      mono: true,
      alinhar: 'direita',
      celula: (l) => (
        <span className={cx(COR_PRAZO[l.prazo?.nivel ?? 'sem'])} data-nivel={l.prazo?.nivel ?? 'sem'}>
          {textoDoPrazo(l.prazo)}
        </span>
      ),
    },
    {
      id: 'situacao',
      titulo: 'Situação',
      largura: 'minmax(120px,1fr)',
      celula: (l) => (
        <span className="flex min-w-0 flex-col">
          <Situacao tom={l.situacao.tom}>{l.situacao.texto}</Situacao>
        </span>
      ),
    },
  ]

  return (
    <div data-testid="n05-fila" className="flex flex-col gap-2">
      <Tabela
        rotulo="Fila de transmissão"
        colunas={colunas}
        linhas={linhas}
        chave={(l) => l.nota.id}
        selecionada={destaqueId ?? null}
        alturaLinha={40}
        vazio={<p className="py-6 text-center text-celula text-secundario">Nenhuma nota esperando transmissão.</p>}
        cartao={(l) => ({
          titulo: (
            <span data-testid="n05-linha" data-nota={l.nota.id}>
              NFC-e {rotuloNota(l.nota)} · {horaLocal(inicioDaContingencia(l.nota))}
            </span>
          ),
          sub: (
            <span className={COR_PRAZO[l.prazo?.nivel ?? 'sem']} data-nivel={l.prazo?.nivel ?? 'sem'}>
              Prazo {textoDoPrazo(l.prazo)}
            </span>
          ),
          direita: reais(l.nota.total),
          direitaSub: <Situacao tom={l.situacao.tom}>{l.situacao.texto}</Situacao>,
        })}
      />
      {linhas.filter((l) => l.detalhe).map((l) => (
        <p key={l.nota.id} className="text-meta text-secundario" data-testid="n05-detalhe">
          NFC-e {numeroNota(l.nota.numero)}: {l.detalhe}
        </p>
      ))}
    </div>
  )
}
