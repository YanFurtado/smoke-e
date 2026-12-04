// N01 · CPF (ou CNPJ) na nota. Para o consumidor que quer o documento na NFC-e sem ter cadastro: quem tem cadastro entra pelo F1 (D13),
// e o definir_cliente_venda já leva o documento dele para a nota. Quem confere os dígitos é o banco (definir_cpf_nota); aqui só se
// avisa antes de mandar, para o operador não esperar uma resposta de erro.
import { useRef, useState } from 'react'
import { Botao, Campo, Janela, useTeclas } from '@/ui'
import { documentoValido, mascararDocumento, soDigitos } from './regras'

export interface JanelaCpfNotaProps {
  aberta: boolean
  /** Documento que já está na nota (só dígitos ou formatado). */
  atual: string | null
  /** Grava na venda (null tira). Se lançar, a mensagem aparece na janela e ela fica aberta. */
  aoGravar: (documento: string | null) => Promise<void>
  aoFechar: () => void
}

export function JanelaCpfNota(props: JanelaCpfNotaProps) {
  if (!props.aberta) return null
  return <Aberta {...props} />
}

function Aberta({ atual, aoGravar, aoFechar }: Omit<JanelaCpfNotaProps, 'aberta'>) {
  const [texto, setTexto] = useState(() => mascararDocumento(atual ?? ''))
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const emVoo = useRef(false)
  const campo = useRef<HTMLInputElement>(null)

  const digitos = soDigitos(texto)
  const completo = digitos.length === 11 || digitos.length === 14
  const invalido = completo && !documentoValido(digitos)
  const podeConfirmar = completo && !invalido && !gravando
  const rotulo = digitos.length > 11 ? 'CNPJ' : 'CPF'

  const gravar = async (documento: string | null) => {
    if (emVoo.current) return
    emVoo.current = true
    setGravando(true)
    setErro(null)
    try {
      await aoGravar(documento)
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível gravar. Tente de novo')
      emVoo.current = false
      setGravando(false)
    }
  }

  const confirmar = () => {
    if (podeConfirmar) void gravar(digitos)
  }

  return (
    <Janela
      aberta
      titulo="CPF na nota"
      aoFechar={() => !gravando && aoFechar()}
      focoInicial={campo}
      rodape={
        <>
          {atual && (
            <Botao variante="perigo" disabled={gravando} onClick={() => void gravar(null)}>
              Tirar da nota
            </Botao>
          )}
          <Botao disabled={gravando} onClick={aoFechar}>
            Voltar
          </Botao>
          <Botao variante="principal" tecla="Enter" disabled={!podeConfirmar} onClick={confirmar}>
            {gravando ? 'Gravando' : 'Pôr na nota'}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Atalho aoEnter={confirmar} ativo={podeConfirmar} />
        <p className="text-corpo text-secundario">
          O documento sai na NFC-e e no DANFE. Quem já tem cadastro entra pelo F1, e o documento do cadastro vai sozinho para a nota.
        </p>
        <Campo
          ref={campo}
          rotulo={`${rotulo} do consumidor`}
          inputMode="numeric"
          autoComplete="off"
          mono
          value={texto}
          disabled={gravando}
          placeholder="000.000.000-00"
          erro={invalido ? `${rotulo} inválido: confira os números` : (erro ?? undefined)}
          ajuda={completo ? undefined : 'Só números. 11 dígitos para CPF, 14 para CNPJ'}
          onChange={(e) => {
            setTexto(mascararDocumento(e.target.value))
            setErro(null)
          }}
        />
      </div>
    </Janela>
  )
}

/** Enter no campo confirma (a camada de teclado é a da janela: este componente fica dentro dela). */
function Atalho({ aoEnter, ativo }: { aoEnter: () => void; ativo: boolean }) {
  useTeclas({ Enter: () => (ativo ? aoEnter() : false) }, { tambemEmCampo: true })
  return null
}
