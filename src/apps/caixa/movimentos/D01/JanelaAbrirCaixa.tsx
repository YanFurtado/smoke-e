// D01 · janela Abrir caixa: usuário fixo do terminal já preenchido e só leitura, senha dele e fundo de
// troco (sugestão de HOST › Configurações › Regras do caixa). A senha, o usuário inativo e a criação do
// caixa ficam com a RPC abrir_caixa (hora do servidor); aqui só se mostra o que ela responde.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, Icone, Janela } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { nomeDoTerminal, useHoraServidor } from '@/apps/caixa/_moldura'
import { abrir } from './banco'
import { filtrarValor, formatarDataCurta, formatarValor, lerValor } from './formato'
import { useSituacaoCaixa } from './situacao'

export interface JanelaAbrirCaixaProps {
  aberta: boolean
  /** Esc, Fechar: volta para a tela de antes. */
  aoFechar: () => void
  /** Caixa aberto (id do caixa novo). A situação do caixa já foi relida quando isto é chamado. */
  aoAbrir?: (caixaId: string) => void
}

export function JanelaAbrirCaixa({ aberta, aoFechar, aoAbrir }: JanelaAbrirCaixaProps) {
  if (!aberta) return null
  return <JanelaAberta aoFechar={aoFechar} aoAbrir={aoAbrir} />
}

interface Erros {
  usuario?: string
  senha?: string
  fundo?: string
  geral?: string
}

function JanelaAberta({ aoFechar, aoAbrir }: Omit<JanelaAbrirCaixaProps, 'aberta'>) {
  const { situacao, info, erro, recarregar } = useSituacaoCaixa()
  const hora = useHoraServidor()
  const idForm = useId()
  const campoSenha = useRef<HTMLInputElement>(null)
  const [senha, setSenha] = useState('')
  const [fundo, setFundo] = useState<string | null>(null) // null = ainda não chegou a sugestão
  const [erros, setErros] = useState<Erros>({})
  const [enviando, setEnviando] = useState(false)

  // Fundo de troco: a sugestão das Regras do caixa, uma vez só (não apaga o que o operador digitou).
  const sugerido = info?.fundo_troco_sugerido
  useEffect(() => {
    if (fundo == null && info) setFundo(formatarValor(Number(sugerido ?? 0)))
  }, [info, sugerido, fundo])

  const fixo = info?.usuario_fixo ?? null
  const inativo = !!fixo && !fixo.ativo
  const podeDigitar = !!info && !!fixo && !inativo && situacao !== 'aberto'
  const msData = hora ?? (info ? Date.parse(info.agora) : null)
  const terminal = info ? nomeDoTerminal(info.terminal.numero) : null

  // A senha recebe o foco quando o terminal chega (a janela abre antes da resposta do banco).
  useEffect(() => {
    if (podeDigitar) campoSenha.current?.focus()
  }, [podeDigitar])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enviando || !info || !podeDigitar) return
    const valor = lerValor(fundo ?? '')
    const novos: Erros = {}
    if (!senha) novos.senha = 'Informe a senha'
    if (valor == null) novos.fundo = 'Informe o fundo de troco'
    setErros(novos)
    if (novos.senha || novos.fundo) {
      if (novos.senha) campoSenha.current?.focus()
      return
    }
    setEnviando(true)
    try {
      const caixaId = await abrir(info.terminal.id, senha, valor as number)
      await recarregar()
      aoAbrir?.(caixaId)
    } catch (falha) {
      const e2 = falha instanceof ErroRpc ? falha : new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')
      if (e2.codigo === 'senha_incorreta') {
        setErros({ senha: e2.message })
        campoSenha.current?.select()
        campoSenha.current?.focus()
      } else if (e2.codigo === 'usuario_inativo') {
        setErros({ usuario: e2.message })
        void recarregar()
      } else if (e2.codigo === 'valor_invalido') {
        setErros({ fundo: e2.message })
      } else if (e2.codigo === 'caixa_ja_aberto') {
        setErros({ geral: e2.message })
        await recarregar()
      } else {
        setErros({ geral: e2.message })
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo="Abrir caixa"
      aoFechar={aoFechar}
      largura={480}
      rodape={
        <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={!podeDigitar || enviando}>
          {enviando ? 'Abrindo caixa' : 'Abrir caixa'}
        </Botao>
      }
    >
      <form id={idForm} onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <p className="min-h-5 text-celula text-secundario">{[terminal, msData != null && formatarDataCurta(msData)].filter(Boolean).join(' · ')}</p>

        {situacao === 'carregando' && <p className="text-corpo text-apagado">Lendo o terminal</p>}
        {situacao === 'sem_terminal' && (
          <Aviso tom="erro" titulo="Este aparelho não tem terminal">
            O caixa abre só num terminal (Terminal 01, Terminal 02). Defina o terminal deste aparelho.
          </Aviso>
        )}
        {situacao === 'erro' && (
          <Aviso
            tom="erro"
            titulo={erro ?? 'Erro no servidor. Tente de novo'}
            acao={
              <Botao tamanho="compacto" onClick={() => void recarregar()}>
                Tentar de novo
              </Botao>
            }
          />
        )}
        {situacao === 'aberto' && <Aviso tom="info" titulo="O caixa deste terminal já está aberto" />}
        {info && !fixo && (
          <Aviso tom="erro" titulo="Este terminal não tem usuário fixo">
            Defina o usuário do terminal em HOST › Usuários.
          </Aviso>
        )}
        {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}

        {info && fixo && (
          <>
            <Campo
              rotulo="Usuário"
              value={fixo.nome}
              readOnly
              aria-readonly
              tabIndex={-1}
              erro={inativo ? 'Usuário inativo' : erros.usuario}
              sufixo={<Icone nome="cadeado" rotulo="Usuário fixo do terminal" />}
            />
            <Campo
              ref={campoSenha}
              rotulo="Senha"
              type="password"
              autoComplete="current-password"
              inputMode="text"
              data-autofoco
              value={senha}
              disabled={!podeDigitar || enviando}
              erro={erros.senha}
              onChange={(e) => {
                setSenha(e.target.value)
                if (erros.senha) setErros((x) => ({ ...x, senha: undefined }))
              }}
              className="mt-4"
            />
            <Campo
              rotulo="Fundo de troco"
              mono
              inputMode="decimal"
              value={fundo ?? ''}
              disabled={!podeDigitar || enviando}
              erro={erros.fundo}
              ajuda="Sugestão de HOST › Configurações › Regras do caixa"
              onChange={(e) => {
                setFundo(filtrarValor(e.target.value))
                if (erros.fundo) setErros((x) => ({ ...x, fundo: undefined }))
              }}
              onBlur={() => {
                const v = lerValor(fundo ?? '')
                if (v != null) setFundo(formatarValor(v))
              }}
              onFocus={(e) => e.currentTarget.select()}
            />
          </>
        )}
      </form>
    </Janela>
  )
}
