// promover: janela Sim/Não da especificação ("? Deseja…"). S ou Enter confirma; N ou Esc volta.
import type { ReactNode } from 'react'
import { Botao } from './Botao'
import { Janela } from './Janela'

export interface SimNaoProps {
  /** A pergunta, com interrogação: "Cancelar o item?" */
  pergunta: string
  /** O que vai ser afetado (ex.: o item com número, nome, quantidade × preço). */
  detalhe?: ReactNode
  sim?: string
  nao?: string
  /** Sim em vermelho (cancelar, excluir). */
  perigo?: boolean
  aoResponder: (sim: boolean) => void
}

export function SimNao({ pergunta, detalhe, sim = 'Sim', nao = 'Não', perigo = false, aoResponder }: SimNaoProps) {
  const confirmar = () => aoResponder(true)
  const voltar = () => aoResponder(false)
  return (
    <Janela
      titulo="Confirmar"
      aoFechar={voltar}
      teclas={{ s: confirmar, Enter: confirmar, n: voltar, Escape: voltar }}
      rodape={
        <>
          <Botao tecla="N" onClick={voltar}>
            {nao}
          </Botao>
          <Botao tipo={perigo ? 'perigo' : 'escuro'} tecla="S" onClick={confirmar} data-foco-inicial>
            {sim}
          </Botao>
        </>
      }
    >
      <div className="flex gap-4 px-6 pt-6 pb-8">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-(--interrogacao) text-[18px] leading-6 font-medium text-white"
        >
          ?
        </span>
        <div className="min-w-0 flex-1 pt-1">
          <p className="text-[15px] leading-[22px] font-medium">{pergunta}</p>
          {detalhe && <div className="mt-3 text-[13px] leading-5 text-(--texto-2)">{detalhe}</div>}
        </div>
      </div>
    </Janela>
  )
}
