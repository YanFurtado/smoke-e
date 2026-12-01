// De / Até do estoque (H10, H11): dois botões com a data e o calendário (CalendarioPeriodo). O calendário abre
// para cima; se não couber acima dos botões, abre para baixo. Data futura não é aceita.
// Controlado pelo pai (aberto, aoAlternar), que fecha o calendário com o Esc antes de sair da tela.
import { useLayoutEffect, useRef, useState } from 'react'
import { Botao, cx } from '@/ui'
import { CalendarioPeriodo } from './CalendarioPeriodo'
import { dataBr } from './locais'

export interface SeletorPeriodoProps {
  de: string | null
  ate: string | null
  /** Hoje no servidor ('AAAA-MM-DD'). */
  hoje: string | null
  /** Dias para marcar no calendário (com movimento). */
  marcados?: ReadonlySet<string>
  aoMudar: (de: string, ate: string) => void
  aberto: boolean
  aoAlternar: (aberto: boolean) => void
  /** Prefixo dos data-testid: `<prefixo>-de` e `<prefixo>-ate`. */
  prefixo: string
  className?: string
}

const VAZIO: ReadonlySet<string> = new Set()
const ALTURA_CALENDARIO = 340

export function SeletorPeriodo({ de, ate, hoje, marcados = VAZIO, aoMudar, aberto, aoAlternar, prefixo, className }: SeletorPeriodoProps) {
  const caixa = useRef<HTMLDivElement>(null)
  const [paraCima, setParaCima] = useState(false)

  useLayoutEffect(() => {
    if (aberto && caixa.current) setParaCima(caixa.current.getBoundingClientRect().top > ALTURA_CALENDARIO)
  }, [aberto])

  return (
    <div ref={caixa} className={cx('relative grid grid-cols-2 gap-3 tablet:flex tablet:items-center tablet:gap-2', className)}>
      {(['de', 'ate'] as const).map((qual) => {
        const valor = qual === 'de' ? de : ate
        return (
          <div key={qual} className="flex min-w-0 flex-col gap-1 tablet:flex-row tablet:items-center tablet:gap-2">
            <span className="text-celula text-secundario">{qual === 'de' ? 'De' : 'Até'}</span>
            <Botao
              icone="calendario"
              onClick={() => aoAlternar(!aberto)}
              aria-expanded={aberto}
              aria-label={`${qual === 'de' ? 'Data inicial' : 'Data final'}: ${valor ? dataBr(valor) : ''}`}
              data-testid={`${prefixo}-${qual}`}
              className="justify-start font-mono"
            >
              {valor ? dataBr(valor) : '—'}
            </Botao>
          </div>
        )
      })}
      {aberto && hoje && de && ate && (
        <CalendarioPeriodo
          className={cx('absolute left-0 z-30', paraCima ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]')}
          de={de}
          ate={ate}
          hoje={hoje}
          marcados={marcados}
          aoMudar={aoMudar}
          aoFechar={() => aoAlternar(false)}
        />
      )}
    </div>
  )
}
