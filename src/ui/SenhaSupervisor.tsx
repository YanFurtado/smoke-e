import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso } from './Aviso'
import { Botao } from './Botao'
import { Campo } from './Campo'
import { cx } from './cx'
import { Janela } from './Janela'
import { useTeclas } from './useTeclas'

export interface Autorizador {
  /** Login usado na RPC autorizar. */
  usuario: string
  nome: string
  /** Administrador, Gerente ou Supervisor de caixa (quem filtra é quem chama). */
  perfil: string
}

export interface SenhaSupervisorProps {
  aberta: boolean
  /** Motivo do pedido, no topo. Ex.: "Desconto de 8% acima do limite de 5%". */
  motivo: string
  /** Linha de apoio do motivo. Ex.: "Venda 1 · desconto de R$ 8,00 em R$ 100,00". */
  detalhe?: string
  /** Quem pode autorizar. Sem lista, aparece um campo Usuário. */
  autorizadores?: Autorizador[]
  /** Só a casca: quem chama confere a senha (RPC autorizar, pdv-retaguarda). */
  aoConfirmar: (usuario: string, senha: string) => void
  aoCancelar: () => void
  /** Ex.: "Senha incorreta". Limpa a senha digitada. */
  erro?: string
  /** Enquanto confere: desativa o botão. */
  aguardando?: boolean
  titulo?: string
}

/**
 * D09 Senha do supervisor. Setas escolhem quem autoriza (mesmo com o foco na senha), Enter autoriza,
 * Esc volta. A chamada à RPC fica com quem usa o componente.
 */
export function SenhaSupervisor({ aberta, ...props }: SenhaSupervisorProps) {
  if (!aberta) return null
  return <SenhaAberta {...props} />
}

function SenhaAberta({ motivo, detalhe, autorizadores = [], aoConfirmar, aoCancelar, erro, aguardando, titulo = 'Senha do supervisor' }: Omit<SenhaSupervisorProps, 'aberta'>) {
  const idForm = useId()
  const idLista = useId()
  const temLista = autorizadores.length > 0
  const [indice, setIndice] = useState(0)
  const [usuarioDigitado, setUsuarioDigitado] = useState('')
  const [senha, setSenha] = useState('')
  const campoSenha = useRef<HTMLInputElement>(null)
  const campoUsuario = useRef<HTMLInputElement>(null)

  const escolhido = temLista ? autorizadores[Math.min(indice, autorizadores.length - 1)] : undefined
  const usuario = escolhido ? escolhido.usuario : usuarioDigitado.trim()

  useEffect(() => {
    if (erro) {
      setSenha('')
      campoSenha.current?.focus()
    }
  }, [erro])

  return (
    <Janela
      aberta
      titulo={titulo}
      aoFechar={aoCancelar}
      largura={480}
      focoInicial={temLista ? campoSenha : campoUsuario}
      rodape={
        <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={aguardando || !usuario || !senha}>
          Autorizar
        </Botao>
      }
    >
      {temLista && <SetasAutorizador total={autorizadores.length} setIndice={setIndice} />}
      <form
        id={idForm}
        className="flex flex-col gap-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (!aguardando && usuario && senha) aoConfirmar(usuario, senha)
        }}
      >
        <Aviso tom="aviso" titulo={motivo}>
          {detalhe}
        </Aviso>

        {temLista ? (
          <div className="flex flex-col gap-2">
            <span id={idLista} className="text-celula text-secundario">
              Quem autoriza
            </span>
            <div
              role="listbox"
              aria-labelledby={idLista}
              aria-activedescendant={`${idLista}-${indice}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  setIndice((i) => Math.max(0, Math.min(autorizadores.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))))
                }
              }}
              className="flex flex-col rounded-cartao border border-linha bg-cartao p-1"
            >
              {autorizadores.map((a, i) => (
                <div
                  key={a.usuario}
                  id={`${idLista}-${i}`}
                  role="option"
                  aria-selected={i === indice}
                  onClick={() => {
                    setIndice(i)
                    campoSenha.current?.focus()
                  }}
                  className={cx(
                    'flex min-h-14 cursor-pointer flex-col justify-center rounded-linha px-3 py-2',
                    i === indice ? 'selecionado' : 'hover:bg-fundo',
                  )}
                >
                  <span className="text-corpo text-tinta">{a.nome}</span>
                  <span className="text-meta text-apagado">{a.perfil}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Campo ref={campoUsuario} rotulo="Usuário" autoComplete="off" value={usuarioDigitado} onChange={(e) => setUsuarioDigitado(e.target.value)} />
        )}

        <Campo
          ref={campoSenha}
          rotulo={escolhido ? `Senha de ${escolhido.nome}` : 'Senha'}
          type="password"
          autoComplete="off"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erro}
        />
      </form>
    </Janela>
  )
}

function SetasAutorizador({ total, setIndice }: { total: number; setIndice: (f: (i: number) => number) => void }) {
  useTeclas(
    {
      ArrowDown: () => setIndice((i) => Math.min(total - 1, i + 1)),
      ArrowUp: () => setIndice((i) => Math.max(0, i - 1)),
    },
    { tambemEmCampo: true },
  )
  return null
}
