// Relatório dos concluídos: pré-visualização A4 (a mesma página que sai na impressora) e Imprimir.
import { useMemo, useRef } from 'react'
import { Botao, Janela } from '@/ui'
import { htmlRelatorio, type DadosRelatorio } from './htmlRelatorio'

export function JanelaRelatorio({ dados, aoFechar }: { dados: DadosRelatorio; aoFechar: () => void }) {
  const html = useMemo(() => htmlRelatorio(dados), [dados])
  const quadro = useRef<HTMLIFrameElement>(null)

  function imprimir() {
    const w = quadro.current?.contentWindow
    if (!w) return
    w.focus()
    w.print()
  }

  return (
    <Janela
      aberta
      titulo="Relatório de chamados concluídos"
      aoFechar={aoFechar}
      largura={860}
      className="!p-0"
      rodape={
        <>
          <Botao onClick={aoFechar} tecla="Esc">
            Fechar
          </Botao>
          <Botao variante="principal" icone="impressora" onClick={imprimir}>
            Imprimir
          </Botao>
        </>
      }
    >
      <iframe ref={quadro} title="Pré-visualização do relatório" srcDoc={html} className="block h-[60vh] w-full border-0 bg-white" />
    </Janela>
  )
}
