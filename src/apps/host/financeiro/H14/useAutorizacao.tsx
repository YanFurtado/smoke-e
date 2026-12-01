// promover
// Senha de quem tem a permissão (D09) para uma gravação: tenta sem token; se o banco responder
// senha_administrador ou senha_supervisor, pede quem autoriza e a senha, pega o token (autorizar) e repete.
// Igual ao da H19, sem o lote; candidato a ir para @/lib/sessao.
import { useState, type ReactNode } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { SenhaSupervisor } from '@/ui'
import { pedirToken, quemAutoriza } from './dados'

interface Pedido {
  acao: string
  motivo: string
  administrador: boolean
  autorizadores: { id: string; nome: string; perfil: string }[]
  resolver: (token: string) => void
  rejeitar: (e: unknown) => void
}

export const CANCELADO = 'cancelado'

export function useAutorizacao(lojaId?: string) {
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [erro, setErro] = useState<string | undefined>()
  const [aguardando, setAguardando] = useState(false)

  async function executar<T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>): Promise<T> {
    try {
      return await gravar(null)
    } catch (e) {
      if (!(e instanceof ErroRpc) || (e.codigo !== 'senha_administrador' && e.codigo !== 'senha_supervisor')) throw e
      const lista = await quemAutoriza(acao, lojaId).catch(() => [])
      const token = await new Promise<string>((resolver, rejeitar) => {
        setErro(undefined)
        setPedido({ acao, motivo, administrador: e.codigo === 'senha_administrador', autorizadores: lista, resolver, rejeitar })
      })
      return await gravar(token)
    }
  }

  async function confirmar(autorizadorId: string, senha: string) {
    if (!pedido) return
    setAguardando(true)
    try {
      const token = await pedirToken(pedido.acao, autorizadorId, senha, pedido.motivo)
      const p = pedido
      setPedido(null)
      p.resolver(token)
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

  return { executar, janela }
}
