// Senha de quem tem a permissão (D09) para as gravações da H19. Quem tem `usuarios.gerenciar` passa direto
// (a RPC aceita sem token); quem não tem recebe senha_administrador, escolhe quem autoriza, digita a senha,
// autorizar() devolve o token de uso único e a gravação é repetida com ele.
// Dentro de um lote (várias gravações de um Salvar), a senha confirmada pede um token novo para cada RPC
// sem abrir a janela de novo; ao fim do lote ela é esquecida.
import { useRef, useState, type ReactNode } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { SenhaSupervisor } from '@/ui'
import type { FonteH19 } from './fonte'
import type { Autorizador } from './tipos'

interface Pedido {
  acao: string
  motivo: string
  administrador: boolean
  autorizadores: Autorizador[]
  resolver: (token: string) => void
  rejeitar: (e: unknown) => void
}

export const CANCELADO = 'cancelado'

export function useAutorizacao(fonte: () => FonteH19) {
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [erro, setErro] = useState<string | undefined>()
  const [aguardando, setAguardando] = useState(false)
  const credencial = useRef<{ id: string; senha: string } | null>(null)

  async function pedirSenha(acao: string, motivo: string, administrador: boolean): Promise<string> {
    const lista = await fonte().autorizadores(acao).catch(() => [] as Autorizador[])
    return await new Promise<string>((resolver, rejeitar) => {
      setErro(undefined)
      setPedido({ acao, motivo, administrador, autorizadores: lista, resolver, rejeitar })
    })
  }

  /** Roda a gravação; se o banco pedir senha, abre a janela e repete com o token. */
  async function executar<T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>): Promise<T> {
    if (credencial.current) {
      const tok = await fonte().autorizar(acao, credencial.current.id, credencial.current.senha, motivo)
      return await gravar(tok)
    }
    try {
      return await gravar(null)
    } catch (e) {
      if (!(e instanceof ErroRpc) || (e.codigo !== 'senha_administrador' && e.codigo !== 'senha_supervisor')) throw e
      const tok = await pedirSenha(acao, motivo, e.codigo === 'senha_administrador')
      return await gravar(tok)
    }
  }

  /** Várias gravações com uma senha só. */
  async function lote<T>(fn: () => Promise<T>): Promise<T> {
    credencial.current = null
    try {
      return await fn()
    } finally {
      credencial.current = null
    }
  }

  async function confirmar(autorizadorId: string, senha: string) {
    if (!pedido) return
    setAguardando(true)
    try {
      const tok = await fonte().autorizar(pedido.acao, autorizadorId, senha, pedido.motivo)
      credencial.current = { id: autorizadorId, senha }
      const p = pedido
      setPedido(null)
      p.resolver(tok)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Senha incorreta')
    } finally {
      setAguardando(false)
    }
  }

  function cancelar() {
    const p = pedido
    setPedido(null)
    p?.rejeitar(new ErroRpc(CANCELADO, 'Gravação cancelada: a senha não foi informada'))
  }

  const janela: ReactNode = (
    <SenhaSupervisor
      aberta={!!pedido}
      titulo={pedido?.administrador ? 'Senha do administrador' : 'Senha do supervisor'}
      motivo={pedido?.motivo ?? ''}
      detalhe="Você não tem esta permissão. Quem tem autoriza com a senha dele"
      autorizadores={pedido?.autorizadores.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
      aoConfirmar={(id, senha) => void confirmar(id, senha)}
      aoCancelar={cancelar}
      erro={erro}
      aguardando={aguardando}
    />
  )

  return { executar, lote, janela }
}
