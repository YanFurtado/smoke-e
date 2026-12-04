/*
  Peças locais dos Ajustes (O08): a linha "rótulo à esquerda, campo curto com unidade à direita" da prévia e o aviso de
  resultado de cada cartão. // promover: se outra tela dos donos precisar de formulário em linha.
*/
import { cx } from '@/ui'

export type Mensagem = { tipo: 'ok' | 'erro'; texto: string } | null

/** Rótulo à esquerda e campo curto com a unidade (%, R$) à direita. `invalido` pinta a borda e avisa o leitor de tela. */
export function LinhaAjuste({
  id,
  rotulo,
  unidade,
  valor,
  aoMudar,
  invalido,
  desativado,
  inputMode = 'decimal',
  largura = 'w-[104px]',
  maxLength,
  placeholder,
}: {
  id: string
  rotulo: string
  unidade?: string
  valor: string
  aoMudar: (v: string) => void
  invalido?: boolean
  desativado?: boolean
  inputMode?: 'decimal' | 'text'
  largura?: string
  maxLength?: number
  placeholder?: string
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="min-w-0 text-[15px] leading-snug">
        {rotulo}
      </label>
      <span className={cx('relative flex shrink-0 items-center', largura)}>
        <input
          id={id}
          inputMode={inputMode}
          value={valor}
          disabled={desativado}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete="off"
          aria-invalid={invalido ? true : undefined}
          onChange={(e) => aoMudar(e.target.value)}
          className={cx(
            'h-12 w-full min-w-0 rounded-controle border-[1.5px] bg-loja-cartao pl-3 text-base outline-none tablet:text-[15px]',
            unidade ? 'pr-8' : 'pr-3',
            'focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)] disabled:opacity-60',
            invalido ? 'border-loja-erro' : 'border-loja-linha',
          )}
        />
        {unidade && (
          <span aria-hidden className="pointer-events-none absolute right-3 text-[12px] text-loja-apagado">
            {unidade}
          </span>
        )}
      </span>
    </div>
  )
}

/** Resultado de gravar (ok em verde, erro em vermelho), logo abaixo do botão. */
export function AvisoAjuste({ mensagem }: { mensagem: Mensagem }) {
  if (!mensagem) return null
  return (
    <p
      role={mensagem.tipo === 'erro' ? 'alert' : 'status'}
      className={cx('rounded-controle px-3.5 py-2.5 text-[13.5px] font-medium', mensagem.tipo === 'erro' ? 'bg-loja-erro/8 text-loja-erro' : 'bg-loja-verde/10 text-loja-verde-escuro')}
    >
      {mensagem.texto}
    </p>
  )
}

/** Etiqueta "Provisório" dos valores que vieram do protótipo e ainda não foram confirmados. */
export function EtiquetaProvisorio() {
  return <span className="rounded-full bg-loja-amarelo/25 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#7a5600]">Provisório</span>
}
