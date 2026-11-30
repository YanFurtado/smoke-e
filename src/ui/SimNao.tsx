import { useRef, type ReactNode } from 'react'
import { Botao } from './Botao'
import { Janela } from './Janela'
import { useTeclas } from './useTeclas'

export interface SimNaoProps {
  aberta: boolean
  /** A pergunta, sem ponto final de exclamação. Ex.: "Cancelar o item?" */
  pergunta: string
  /** O que está em jogo (ex.: o item com número, nome, quantidade × preço = total). Aparece num quadro cinza. */
  detalhe?: ReactNode
  aoSim: () => void
  aoNao: () => void
  /** Título da janela. Padrão: "Confirmar". */
  titulo?: string
  rotuloSim?: string
  rotuloNao?: string
  /** Sim em vermelho (ação que desfaz algo: cancelar cupom, excluir). */
  perigo?: boolean
}

/** Janela Sim/Não com a interrogação azul. S ou Enter confirma; N ou Esc volta. O foco começa no Sim. */
export function SimNao({ aberta, pergunta, detalhe, aoSim, aoNao, titulo = 'Confirmar', rotuloSim = 'Sim', rotuloNao = 'Não', perigo }: SimNaoProps) {
  const sim = useRef<HTMLButtonElement>(null)
  return (
    <Janela
      aberta={aberta}
      titulo={titulo}
      aoFechar={aoNao}
      largura={440}
      focoInicial={sim}
      rodape={
        <>
          <Botao tecla="N" onClick={aoNao}>
            {rotuloNao}
          </Botao>
          <Botao ref={sim} variante={perigo ? 'perigo' : 'escuro'} tecla="S" onClick={aoSim}>
            {rotuloSim}
          </Botao>
        </>
      }
    >
      <TeclasSimNao aoSim={aoSim} aoNao={aoNao} />
      <div className="flex gap-4">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pergunta text-lg font-medium text-white">
          ?
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
          <p className="text-destaque font-medium">{pergunta}</p>
          {detalhe && <div className="rounded-controle bg-campo p-4 text-celula text-secundario">{detalhe}</div>}
        </div>
      </div>
    </Janela>
  )
}

function TeclasSimNao({ aoSim, aoNao }: { aoSim: () => void; aoNao: () => void }) {
  useTeclas({ S: aoSim, Enter: aoSim, N: aoNao })
  return null
}
