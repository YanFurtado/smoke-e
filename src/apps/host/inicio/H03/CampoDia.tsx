// promover: campo de um dia só, no desenho do campo do PDV (ícone, data em Menlo). A H10 e os relatórios têm o seletor de período.
// O texto visível é sempre dd/mm/aaaa; o <input type="date"> fica por cima, sem aparecer, e abre o calendário do aparelho.
import { useId } from 'react'
import { Icone } from '@/ui'
import { dataBr, diaValido } from './formato'

export interface CampoDiaProps {
  /** 'AAAA-MM-DD' */
  valor: string
  /** Último dia que vale: hoje, pelo servidor. Dia futuro não existe para o caixa. */
  maximo: string
  aoMudar: (dia: string) => void
}

const INDICADOR =
  '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0'

export function CampoDia({ valor, maximo, aoMudar }: CampoDiaProps) {
  const id = useId()
  return (
    <div className="w-full tablet:w-44">
      <label htmlFor={id} className="sr-only">
        Dia dos caixas
      </label>
      <div className="relative flex h-10 items-center rounded-controle border border-linha-forte bg-cartao transition-colors duration-150 ease-padrao focus-within:border-app focus-within:ring-1 focus-within:ring-app">
        <Icone nome="calendario" className="pointer-events-none absolute left-3 text-apagado" />
        <span aria-hidden className="pointer-events-none pl-9 pr-3 font-mono text-base text-tinta tablet:text-corpo">
          {dataBr(valor)}
        </span>
        <input
          id={id}
          type="date"
          value={valor}
          max={maximo}
          onChange={(e) => {
            const v = e.target.value
            if (!diaValido(v)) return
            aoMudar(v > maximo ? maximo : v)
          }}
          className={`absolute inset-0 h-full w-full min-w-0 cursor-pointer rounded-controle bg-transparent opacity-0 ${INDICADOR}`}
        />
      </div>
    </div>
  )
}
