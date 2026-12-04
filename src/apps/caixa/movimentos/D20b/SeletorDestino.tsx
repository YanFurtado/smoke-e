// promover: escolha de uma entre duas opções em botões lado a lado (Destino da sangria: Conta do banco ou
// Pagamento a fornecedor). Selecionado no mesmo desenho da linha selecionada (fundo cinza claro e borda preta).
import { useId } from 'react'
import { cx } from '@/ui'
import type { DestinoSangria } from './regras'

const OPCOES: { id: DestinoSangria; rotulo: string }[] = [
  { id: 'conta_banco', rotulo: 'Conta do banco' },
  { id: 'pagamento_fornecedor', rotulo: 'Pagamento a fornecedor' },
]

export interface SeletorDestinoProps {
  valor: DestinoSangria
  aoMudar: (destino: DestinoSangria) => void
  desabilitado?: boolean
}

export function SeletorDestino({ valor, aoMudar, desabilitado }: SeletorDestinoProps) {
  const idRotulo = useId()
  return (
    <div className="flex flex-col gap-1">
      <span id={idRotulo} className="text-celula leading-4 text-secundario">
        Destino
      </span>
      <div role="radiogroup" aria-labelledby={idRotulo} className="grid grid-cols-2 gap-2">
        {OPCOES.map((o) => {
          const marcada = valor === o.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={marcada}
              disabled={desabilitado}
              // roving tabindex: só a opção marcada entra na ordem do Tab; setas trocam
              tabIndex={marcada ? 0 : -1}
              onClick={() => aoMudar(o.id)}
              onKeyDown={(e) => {
                const i = OPCOES.findIndex((x) => x.id === valor)
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') aoMudar(OPCOES[(i + 1) % OPCOES.length].id)
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') aoMudar(OPCOES[(i + OPCOES.length - 1) % OPCOES.length].id)
                else return
                e.preventDefault()
                const irmaos = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=radio]')
                const proxima = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % OPCOES.length : (i + OPCOES.length - 1) % OPCOES.length
                irmaos?.[proxima]?.focus()
              }}
              className={cx(
                'min-h-10 rounded-controle px-2 text-corpo transition-colors duration-150 ease-padrao disabled:cursor-not-allowed disabled:opacity-45',
                marcada ? 'selecionado text-tinta' : 'border border-linha bg-cartao text-secundario hover:bg-campo hover:text-tinta',
              )}
            >
              {o.rotulo}
            </button>
          )
        })}
      </div>
    </div>
  )
}
