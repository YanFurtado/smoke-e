// promover
// Calendário de período (H10): abre para cima, marca com a cor do HOST os dias que tiveram movimento (sem texto
// embaixo da data), não deixa escolher data futura e só tem o botão Fechar. Primeiro toque = início; segundo = fim.
import { useMemo, useState } from 'react'
import { Botao, cx, Icone } from '@/ui'

export interface CalendarioPeriodoProps {
  de: string
  ate: string
  /** Hoje no servidor ('AAAA-MM-DD'): dias depois dele ficam desativados. */
  hoje: string
  /** Dias marcados ('AAAA-MM-DD'). */
  marcados: ReadonlySet<string>
  aoMudar: (de: string, ate: string) => void
  aoFechar: () => void
  className?: string
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

const iso = (a: number, m: number, d: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function CalendarioPeriodo({ de, ate, hoje, marcados, aoMudar, aoFechar, className }: CalendarioPeriodoProps) {
  const [ano0, mes0] = ate.split('-').map(Number)
  const [mes, setMes] = useState({ a: ano0, m: mes0 - 1 })
  const [escolhendoFim, setEscolhendoFim] = useState(false)

  const dias = useMemo(() => {
    const primeiro = new Date(Date.UTC(mes.a, mes.m, 1)).getUTCDay()
    const total = new Date(Date.UTC(mes.a, mes.m + 1, 0)).getUTCDate()
    return [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)] as (number | null)[]
  }, [mes])

  const mesHoje = hoje.slice(0, 7)
  const podeAvancar = iso(mes.a, mes.m, 1).slice(0, 7) < mesHoje

  function escolher(d: string) {
    if (!escolhendoFim) {
      aoMudar(d, d)
      setEscolhendoFim(true)
    } else {
      aoMudar(d < de ? d : de, d < de ? de : d)
      setEscolhendoFim(false)
    }
  }

  const andar = (n: number) => setMes(({ a, m }) => ({ a: m + n < 0 ? a - 1 : m + n > 11 ? a + 1 : a, m: (m + n + 12) % 12 }))

  return (
    <div role="dialog" aria-label="Escolher período" className={cx('w-[296px] rounded-cartao border border-linha bg-cartao p-3 shadow-janela', className)}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Mês anterior" onClick={() => andar(-1)} className="flex size-10 items-center justify-center rounded-controle text-secundario hover:bg-campo computador:size-8">
          <Icone nome="seta-esquerda" />
        </button>
        <span className="text-corpo text-tinta">
          {MESES[mes.m]} de {mes.a}
        </span>
        <button
          type="button"
          aria-label="Próximo mês"
          disabled={!podeAvancar}
          onClick={() => andar(1)}
          className="flex size-10 items-center justify-center rounded-controle text-secundario hover:bg-campo disabled:opacity-30 computador:size-8"
        >
          <Icone nome="seta-direita" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {SEMANA.map((s, i) => (
          <span key={i} className="py-1 text-meta text-apagado">
            {s}
          </span>
        ))}
        {dias.map((d, i) => {
          if (d == null) return <span key={`v${i}`} />
          const dia = iso(mes.a, mes.m, d)
          const futuro = dia > hoje
          const noPeriodo = dia >= de && dia <= ate
          const ponta = dia === de || dia === ate
          const marcado = marcados.has(dia)
          return (
            <button
              key={dia}
              type="button"
              disabled={futuro}
              aria-pressed={noPeriodo}
              aria-label={`${d} de ${MESES[mes.m]}${marcado ? ', com transferência' : ''}`}
              onClick={() => escolher(dia)}
              className={cx(
                'flex h-10 items-center justify-center rounded-linha font-mono text-celula transition-colors duration-150 ease-padrao computador:h-8',
                futuro && 'cursor-not-allowed text-apagado/50',
                !futuro && !ponta && 'hover:bg-campo',
                ponta ? 'bg-tinta text-sobre-escuro' : noPeriodo ? 'bg-selecao text-tinta' : marcado ? 'bg-host-suave text-host' : 'text-tinta',
                marcado && !ponta && 'font-medium',
              )}
            >
              {d}
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-meta text-apagado">{escolhendoFim ? 'Escolha o último dia' : 'Escolha o primeiro dia'}</span>
        <Botao tamanho="compacto" onClick={aoFechar}>
          Fechar
        </Botao>
      </div>
    </div>
  )
}
