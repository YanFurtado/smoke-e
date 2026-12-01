// D12 · Observação no cupom (F9): uma linha de até 300 caracteres que sai impressa no cupom. Enter grava, vazio apaga,
// Esc volta sem gravar. Vem preenchida com a observação que a venda já tem.
import { useRef, useState } from 'react'
import { Aviso, Botao, Campo, Janela } from '@/ui'
import * as banco from './banco'

export interface ObservacaoProps {
  vendaId: string
  /** Observação que a venda já tem (aparece selecionada). */
  atual?: string | null
  /** Gravou: o texto (ou null, se apagou). Esc: não chama. */
  aoGravar: (texto: string | null) => void
  aoFechar: () => void
}

export function Observacao({ vendaId, atual, aoGravar, aoFechar }: ObservacaoProps) {
  const [texto, setTexto] = useState(atual ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)

  const gravar = async () => {
    if (gravando) return
    setGravando(true)
    setErro(null)
    const limpo = texto.trim()
    try {
      await banco.gravarObservacao(vendaId, limpo)
      aoGravar(limpo || null)
    } catch (e) {
      setGravando(false)
      setErro(e instanceof Error ? e.message : 'Não foi possível gravar a observação. Tente de novo')
    }
  }

  return (
    <Janela
      aberta
      titulo="Observação no cupom"
      aoFechar={() => !gravando && aoFechar()}
      largura={520}
      focoInicial={campo}
      rodape={
        <>
          <Botao onClick={aoFechar} disabled={gravando}>
            Voltar
          </Botao>
          <Botao variante="principal" tecla="Enter" onClick={() => void gravar()} disabled={gravando}>
            {gravando ? 'Gravando' : 'Gravar'}
          </Botao>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void gravar()
        }}
      >
        <Campo
          ref={campo}
          rotulo="Observação que sai impressa no cupom"
          maxLength={banco.LIMITE_OBSERVACAO}
          value={texto}
          ajuda={`${texto.length}/${banco.LIMITE_OBSERVACAO} · deixe vazio para apagar`}
          onChange={(e) => {
            setTexto(e.target.value)
            setErro(null)
          }}
          onFocus={(e) => e.target.select()}
        />
        {erro && <Aviso tom="erro" titulo={erro} />}
        <button type="submit" hidden />
      </form>
    </Janela>
  )
}
