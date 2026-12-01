// Janela Desfazer baixa: motivo obrigatório; a senha do administrador o banco pede (useAutorizacao, na tela).
// Avisa quando o recibo pagou mais de uma parcela: todas voltam a ficar em aberto.
import { useId, useState } from 'react'
import { Aviso, Botao, Campo, Janela, useTamanho } from '@/ui'
import { numeroRecibo } from '../H14/regras'

export interface JanelaDesfazerProps {
  aberta: boolean
  numero: number
  /** Quantas parcelas o recibo pagou. */
  parcelas: number
  aoFechar: () => void
  /** Grava (com a senha do administrador, se o banco pedir). Lança o erro do banco para a janela mostrar. */
  aoConfirmar: (motivo: string) => Promise<void>
}

export function JanelaDesfazer(props: JanelaDesfazerProps) {
  if (!props.aberta) return null
  return <JanelaDesfazerAberta {...props} />
}

function JanelaDesfazerAberta({ numero, parcelas, aoFechar, aoConfirmar }: JanelaDesfazerProps) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | undefined>()
  const [enviando, setEnviando] = useState(false)
  const computador = useTamanho() === 'computador'
  const idForm = useId()

  async function confirmar() {
    if (enviando) return
    if (!motivo.trim()) return setErro('Informe o motivo')
    setErro(undefined)
    setEnviando(true)
    try {
      await aoConfirmar(motivo)
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Janela
      aberta
      largura={520}
      titulo={`Desfazer baixa · Recibo Nº ${numeroRecibo(numero)}`}
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" type="submit" form={idForm} tecla={computador ? 'Enter' : undefined} disabled={enviando}>
            Desfazer baixa
          </Botao>
        </>
      }
    >
      <form
        id={idForm}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void confirmar()
        }}
      >
        <p className="text-corpo text-secundario">
          Serve para corrigir lançamento errado: parcela, forma de pagamento, valor ou cliente. O recibo fica marcado como "Baixa desfeita" e nada é apagado. Depois é só dar a baixa certa de novo.
        </p>
        {parcelas > 1 && (
          <Aviso tom="aviso" titulo={`Este recibo pagou ${parcelas} parcelas`}>
            As {parcelas} voltam a ficar em aberto, com o saldo, a multa e os juros de antes, e o dinheiro sai da conta onde entrou
          </Aviso>
        )}
        <Campo rotulo="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} erro={erro} ajuda="Ex.: forma errada, valor errado, cliente errado" data-autofoco />
        <p className="text-meta text-apagado">Só no mesmo dia da baixa. Pede a senha do administrador</p>
      </form>
    </Janela>
  )
}
