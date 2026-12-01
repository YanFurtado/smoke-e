// Senha de outro usuário para ação sensível (D09), para qualquer tela do caixa ou do HOST. Dono: pdv-retaguarda.
//
// Quem tem a permissão passa direto: a RPC aceita sem token. Quem não tem recebe senha_supervisor ou
// senha_administrador (detail = a chave da permissão); o hook abre a janela da senha com quem pode autorizar
// (autorizadores), confere com autorizar(), recebe o token de uso único (2 minutos) e repete a gravação com ele.
// Dentro de um lote (várias RPCs de um Salvar), a senha confirmada pede um token novo para cada RPC sem abrir
// a janela de novo; ao fim do lote ela é esquecida. Uso no README desta pasta.
import { useRef, useState, type ReactNode } from 'react'
import { autorizadores as rpcAutorizadores, autorizar as rpcAutorizar, ErroRpc } from '@/lib/rpc'
import { SenhaSupervisor } from '@/ui'

export interface AutorizadorSenha {
  id: string
  nome: string
  perfil: string
}

/** De onde vêm a lista de quem autoriza e o token. Padrão: as RPCs do contrato. Testes trocam. */
export interface FonteAutorizacao {
  autorizadores(acao: string, lojaId?: string | null): Promise<AutorizadorSenha[]>
  autorizar(acao: string, autorizadorId: string, senha: string, motivo?: string): Promise<string>
}

export const fonteAutorizacaoReal: FonteAutorizacao = {
  async autorizadores(acao, lojaId) {
    return await rpcAutorizadores({ p_acao: acao, ...(lojaId ? { p_loja_id: lojaId } : {}) })
  },
  async autorizar(acao, autorizadorId, senha, motivo) {
    return await rpcAutorizar({ p_acao: acao, p_autorizador_id: autorizadorId, p_senha: senha, ...(motivo ? { p_motivo: motivo } : {}) })
  },
}

/** Código do ErroRpc lançado quando a pessoa fecha a janela da senha (Esc). Não é erro para mostrar. */
export const AUTORIZACAO_CANCELADA = 'cancelado'

export function autorizacaoCancelada(e: unknown): boolean {
  return e instanceof ErroRpc && e.codigo === AUTORIZACAO_CANCELADA
}

export function pedeSenha(e: unknown): e is ErroRpc {
  return e instanceof ErroRpc && (e.codigo === 'senha_administrador' || e.codigo === 'senha_supervisor')
}

export interface OpcoesAutorizacao {
  /** Fonte da lista e do token (padrão: RPCs autorizadores/autorizar). Aceita função para trocar em teste. */
  fonte?: FonteAutorizacao | (() => FonteAutorizacao)
  /** Loja para filtrar quem autoriza (autorizadores p_loja_id). */
  lojaId?: string | null
  /** Linha de apoio da janela. */
  detalhe?: string
}

interface Pedido {
  acao: string
  motivo: string
  administrador: boolean
  lista: AutorizadorSenha[]
  resolver: (token: string) => void
  rejeitar: (e: unknown) => void
}

export interface UsoAutorizacao {
  /**
   * Roda a gravação. Sem token primeiro; se o banco pedir senha, abre a janela e repete com o token.
   * `acao` = chave da permissão (o detail do erro, quando vier, prevalece). `motivo` vai no topo da janela e em autorizacoes.
   */
  executar<T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>): Promise<T>
  /** Várias gravações com uma senha só. */
  lote<T>(fn: () => Promise<T>): Promise<T>
  /** A janela da senha: renderize uma vez na tela. */
  janela: ReactNode
}

export function useAutorizacao(opcoes: OpcoesAutorizacao = {}): UsoAutorizacao {
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [erro, setErro] = useState<string | undefined>()
  const [aguardando, setAguardando] = useState(false)
  // A senha só é guardada dentro de lote(): fora dele, cada executar que o banco recusa pede a senha de novo
  // (o supervisor só aparece em autorizacoes autorizando o que viu). `chave` é a permissão do detail da recusa.
  const credencial = useRef<{ id: string; senha: string; chave: string } | null>(null)
  const emLote = useRef(false)
  const ops = useRef(opcoes)
  ops.current = opcoes

  const fonte = (): FonteAutorizacao => {
    const f = ops.current.fonte
    return typeof f === 'function' ? f() : (f ?? fonteAutorizacaoReal)
  }

  async function pedirSenha(acao: string, motivo: string, administrador: boolean): Promise<string> {
    const lista = await fonte()
      .autorizadores(acao, ops.current.lojaId)
      .catch(() => [] as AutorizadorSenha[])
    return await new Promise<string>((resolver, rejeitar) => {
      setErro(undefined)
      setPedido({ acao, motivo, administrador, lista, resolver, rejeitar })
    })
  }

  async function executar<T>(acao: string, motivo: string, gravar: (token: string | null) => Promise<T>): Promise<T> {
    if (credencial.current) {
      const tok = await fonte().autorizar(credencial.current.chave, credencial.current.id, credencial.current.senha, motivo)
      return await gravar(tok)
    }
    try {
      return await gravar(null)
    } catch (e) {
      if (!pedeSenha(e)) throw e
      const chave = e.detalhe && /^[a-z_]+\.[a-z_]+$/.test(e.detalhe) ? e.detalhe : acao
      const tok = await pedirSenha(chave, motivo, e.codigo === 'senha_administrador')
      return await gravar(tok)
    }
  }

  async function lote<T>(fn: () => Promise<T>): Promise<T> {
    const aninhado = emLote.current
    if (!aninhado) credencial.current = null
    emLote.current = true
    try {
      return await fn()
    } finally {
      if (!aninhado) {
        emLote.current = false
        credencial.current = null
      }
    }
  }

  async function confirmar(autorizadorId: string, senha: string) {
    if (!pedido) return
    setAguardando(true)
    try {
      const tok = await fonte().autorizar(pedido.acao, autorizadorId, senha, pedido.motivo)
      if (emLote.current) credencial.current = { id: autorizadorId, senha, chave: pedido.acao }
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
    p?.rejeitar(new ErroRpc(AUTORIZACAO_CANCELADA, 'Cancelado: a senha não foi informada'))
  }

  const janela: ReactNode = (
    <SenhaSupervisor
      aberta={!!pedido}
      titulo={pedido?.administrador ? 'Senha do administrador' : 'Senha do supervisor'}
      motivo={pedido?.motivo ?? ''}
      detalhe={opcoes.detalhe ?? 'Você não tem esta permissão. Quem tem autoriza com a senha dele'}
      autorizadores={pedido?.lista.map((a) => ({ usuario: a.id, nome: a.nome, perfil: a.perfil }))}
      aoConfirmar={(id, senha) => void confirmar(id, senha)}
      aoCancelar={cancelar}
      erro={erro}
      aguardando={aguardando}
    />
  )

  return { executar, lote, janela }
}
