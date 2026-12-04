/*
  Cuidados de quem grava no banco pelo painel dos donos (O03, O06, O07, O08).
  As RPCs desta área não têm p_uuid_local: repetir a chamada depois de uma resposta perdida pode gravar duas vezes.
  Por isso, duas regras:
    1. trava síncrona contra duplo envio (um ref, não um estado: dois cliques no mesmo quadro não passam);
    2. resposta perdida (sem conexão, erro do servidor): a tela não afirma nada. Lê o banco de novo e só então diz se
       gravou, se não gravou ou que não deu para conferir (e, nesse caso, não deixa repetir às cegas).
*/
import { useRef } from 'react'
import { ErroRpc } from '@/lib/rpc'

/**
 * A resposta não diz se o banco gravou: sem conexão, erro do servidor ou falha que nem veio do banco.
 * Recusa de regra (valor, permissão, conta já paga…) é resposta certa: nada foi gravado.
 */
export function respostaIncerta(e: unknown): boolean {
  if (e instanceof ErroRpc) return e.codigo === 'sem_conexao' || e.codigo === 'erro_servidor'
  return true
}

export interface Trava {
  /** true se conseguiu travar; false se já havia uma gravação em andamento. */
  pegar: () => boolean
  soltar: () => void
}

/** Trava síncrona: `if (!trava.pegar()) return` na primeira linha de quem grava, `trava.soltar()` no finally. */
export function useTrava(): Trava {
  const ref = useRef<Trava | null>(null)
  if (!ref.current) {
    let ocupada = false
    ref.current = {
      pegar: () => {
        if (ocupada) return false
        ocupada = true
        return true
      },
      soltar: () => {
        ocupada = false
      },
    }
  }
  return ref.current
}

/** Texto padrão quando não foi possível conferir se a gravação aconteceu. */
export const TEXTO_NAO_CONFERIU = 'Não foi possível confirmar se foi gravado. Confira a lista antes de tentar de novo.'
