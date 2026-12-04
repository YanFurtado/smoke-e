/*
  Campo do PIN da C01: quadradinhos com bolinhas, como na prévia, em cima de UM campo de verdade (type=password,
  teclado numérico). O PIN tem de 4 a 6 números (salvar_colaborador): aparecem 4 quadradinhos e mais um a cada
  número depois do quarto. Não envia sozinho no quarto número, porque um PIN de 5 ou 6 dígitos gastaria uma das
  5 tentativas antes da hora; quem envia é o botão Entrar ou o Enter.
*/
import { forwardRef, useState } from 'react'
import { cx } from '@/ui'

export const PIN_MIN = 4
export const PIN_MAX = 6

export interface PinCampoProps {
  valor: string
  aoMudar: (valor: string) => void
  aoEnviar: () => void
  /** Texto lido pelo leitor de tela: "PIN da Carla". */
  rotulo: string
  desativado?: boolean
  /** id do texto de erro, para aria-describedby. */
  idErro?: string
  invalido?: boolean
}

export const PinCampo = forwardRef<HTMLInputElement, PinCampoProps>(function PinCampo(
  { valor, aoMudar, aoEnviar, rotulo, desativado, idErro, invalido },
  ref,
) {
  const [foco, setFoco] = useState(false)
  const casas = Math.min(PIN_MAX, Math.max(PIN_MIN, valor.length + (valor.length >= PIN_MIN ? 1 : 0)))
  return (
    <div className="relative mx-auto w-fit">
      <div aria-hidden="true" className="flex gap-2.5 tablet:gap-3">
        {Array.from({ length: casas }, (_, i) => {
          const atual = foco && i === valor.length
          return (
            <span
              key={i}
              data-pin-casa
              className={cx(
                'grid size-12 place-items-center rounded-cartao border-[1.5px] bg-loja-preto-2 transition-colors duration-150 tablet:size-14',
                invalido ? 'border-loja-erro' : atual ? 'border-loja-verde' : 'border-white/15',
              )}
            >
              {i < valor.length ? (
                <span className="size-2.5 rounded-full bg-white" />
              ) : atual ? (
                <span className="h-6 w-px animate-pulse bg-loja-verde" />
              ) : null}
            </span>
          )
        })}
      </div>
      <input
        ref={ref}
        value={valor}
        onChange={(e) => aoMudar(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX))}
        onFocus={() => setFoco(true)}
        onBlur={() => setFoco(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            aoEnviar()
          }
        }}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={PIN_MAX}
        disabled={desativado}
        aria-label={rotulo}
        aria-invalid={invalido || undefined}
        aria-describedby={idErro}
        data-pin
        // transparente e por cima dos quadradinhos: toque e foco caem no campo; 16 px evita o zoom do iOS
        className="absolute inset-0 size-full cursor-text bg-transparent text-base text-transparent caret-transparent outline-none"
      />
    </div>
  )
})
