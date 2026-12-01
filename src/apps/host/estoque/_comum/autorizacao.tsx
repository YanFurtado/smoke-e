// Comum às telas do estoque (dono: pdv-estoque). Senha de quem tem a permissão (D09): roda a gravação; se o banco
// recusar com senha_supervisor ou senha_administrador, abre a janela, pega o token (autorizar) e repete com ele.
import { useState, type ReactNode } from 'react'
import { autorizadores, autorizar, ErroRpc } from '@/lib/rpc'
import { SenhaSupervisor } from '@/ui'

interface Pedido {
  acao: string
  motivo: string
  administrador: boolean
  lista: { id: string; nome: string; perfil: string }[]
  resolver: (token: string) => void
  rejeitar: (e: unknown) => void
}

export const CANCELADO = 'cancelado'

export function useAutorizacao(lojaId: string) {
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [erro, setErro] = useState<string | undefined>()
  const [aguardando, setAguardando] = useState(false)

  async function executar<T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>): Promise<T> {
    try {
      return await gravar(null)
    } catch (e) {
      if (!(e instanceof ErroRpc) || (e.codigo !== 'senha_supervisor' && e.codigo !== 'senha_administrador')) throw e
      const lista = await autorizadores({ p_acao: acao, p_loja_id: lojaId }).catch(() => [])
      const token = await new Promise<string>((resolver, rejeitar) => {
        setErro(undefined)
        setPedido({ acao, motivo, administrador: e.codigo === 'senha_administrador', lista, resolver, rejeitar })
      })
      return await gravar(token)
    }
  }

  async function confirmar(autorizadorId: string, senha: string) {
    if (!pedido) return
    setAguardando(true)
    try {
      const token = await autorizar({ p_acao: pedido.acao, p_autorizador_id: autorizadorId, p_senha: senha, p_motivo: pedido.motivo })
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
    p?.rejeitar(new ErroRpc(CANCELADO, 'Cancelado: a senha não foi informada'))
  }

  const janela: ReactNode = (
    <SenhaSupervisor
      aberta={!!pedido}
      titulo={pedido?.administrador ? 'Senha do administrador' : 'Senha do supervisor'}
      motivo={pedido?.motivo ?? ''}
      detalhe="Você não tem esta permissão. Quem tem autoriza com a senha dele"
      autorizadores={pedido?.lista.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
      aoConfirmar={(u, s) => void confirmar(u, s)}
      aoCancelar={cancelar}
      erro={erro}
      aguardando={aguardando}
    />
  )

  return { executar, janela }
}
