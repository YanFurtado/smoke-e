// D20, D20b, D21 · a identidade de uma operação de dinheiro (p_uuid_local, migração 1010).
// sangria, suprimento e lancar_credito_cliente devolvem o movimento que já existe quando chega o mesmo uuid, sem lançar de novo e
// sem pedir o token outra vez (a repetição é conferida antes do token, que é de uso único). Por isso a tela não relê o caixa para
// descobrir se gravou: repete com o mesmo uuid e o banco responde.
//
// Regras deste arquivo (uma operação = os mesmos dados no mesmo caixa):
//   - o mesmo uuid em toda nova tentativa da mesma operação (senha pedida no meio, recusa, resposta perdida);
//   - uuid novo depois do sucesso, ou quando o operador muda um valor e a última resposta foi uma recusa (nada foi gravado);
//   - resposta perdida (o banco pode ter gravado): o uuid fica, mesmo que o operador mude um valor. Se o banco já gravou os dados
//     antigos, a nova tentativa volta como uuid_local_em_uso e o operador é avisado; com uuid novo seria um segundo lançamento;
//   - resposta perdida e janela fechada: quem digitar a mesma operação de novo reaproveita o uuid (a lista abaixo vale 10 minutos, até recarregar).
// promover: o mesmo cuidado existe na H07 e na H15 (novoUuid); quando o padrão virar contrato, sai daqui.
import { useRef } from 'react'
import { ErroRpc } from '@/lib/rpc'

export function novoUuid(): string {
  const c: Crypto | undefined = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const b = c ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * A resposta não diz se o banco gravou: sem conexão, erro do servidor ou falha que nem chegou a ser do banco.
 * Recusa de regra (valor, justificativa, gaveta, conta, caixa fechado, senha, token) é resposta certa: não gravou.
 */
export function respostaIncerta(e: unknown): boolean {
  if (e instanceof ErroRpc) return e.codigo === 'sem_conexao' || e.codigo === 'erro_servidor'
  return true
}

/** Recusas do token de uso único: o token não serve mais e a senha precisa ser pedida de novo (o uuid continua o mesmo). */
export const TOKEN_RECUSADO = ['token_usado', 'token_expirado', 'token_invalido']
export const pedeSenhaDeNovo = (e: unknown): boolean => e instanceof ErroRpc && TOKEN_RECUSADO.includes(e.codigo)

/** O que a falha de uma tentativa diz sobre a operação. */
export type Resultado = 'incerta' | 'em_uso' | 'recusada'

export function classificar(e: unknown): Resultado {
  if (respostaIncerta(e)) return 'incerta'
  return e instanceof ErroRpc && e.codigo === 'uuid_local_em_uso' ? 'em_uso' : 'recusada'
}

// Recusas que não vêm da regra da RPC (a conferência da repetição já tinha passado): não provam que a tentativa anterior não gravou.
const SEM_PROVA = new Set(['sessao_expirada', 'sem_permissao', 'rpc_inexistente', 'referencia_invalida', 'repetido'])

/**
 * Operações com resposta perdida: chave dos dados → uuid. Sobrevive à janela fechada (não ao recarregar a página), por 10 minutos:
 * depois disso, os mesmos dados são outra operação (a segunda sangria do dia com o mesmo valor e o mesmo motivo), e reaproveitar o
 * uuid faria o banco devolver a antiga sem lançar a nova. Relógio monotônico, não a hora do computador.
 */
export const VALIDADE_PENDENTE_MS = 10 * 60_000
const pendentes = new Map<string, { uuid: string; em: number }>()
function pendente(chave: string): string | null {
  const p = pendentes.get(chave)
  if (!p) return null
  if (performance.now() - p.em <= VALIDADE_PENDENTE_MS) return p.uuid
  pendentes.delete(chave)
  return null
}

/** Para os testes. */
export function esquecerOperacoesPendentes() {
  pendentes.clear()
}

interface Atual {
  chave: string
  uuid: string
  incerta: boolean
}

export class OperacaoUnica {
  private atual: Atual | null = null

  /** uuid da tentativa. `chave` resume os dados que o banco compara (caixa, tipo, valor, justificativa, destino, conta, cliente, forma). */
  uuid(chave: string): string {
    const a = this.atual
    if (a && a.chave === chave) return a.uuid
    if (a?.incerta) {
      pendentes.delete(a.chave)
      a.chave = chave
      pendentes.set(chave, { uuid: a.uuid, em: performance.now() })
      return a.uuid
    }
    const guardado = pendente(chave)
    this.atual = { chave, uuid: guardado ?? novoUuid(), incerta: guardado != null }
    return this.atual.uuid
  }

  /** A resposta não chegou: o banco pode ter gravado. */
  incerta() {
    if (!this.atual) return
    this.atual.incerta = true
    pendentes.set(this.atual.chave, { uuid: this.atual.uuid, em: performance.now() })
  }

  /** O banco respondeu recusando (e a repetição é conferida antes de qualquer regra): nada foi gravado. */
  recusada() {
    if (!this.atual) return
    this.atual.incerta = false
    pendentes.delete(this.atual.chave)
  }

  /** Gravou (ou o banco disse que já tinha gravado, ou que o uuid é de outros dados): a próxima operação tem uuid novo. */
  encerrar() {
    if (this.atual) pendentes.delete(this.atual.chave)
    this.atual = null
  }

  /** Aplica a falha de uma tentativa à operação e diz de que tipo ela foi. */
  falhou(e: unknown): Resultado {
    const r = classificar(e)
    if (r === 'incerta') this.incerta()
    else if (r === 'em_uso') this.encerrar()
    else if (!(e instanceof ErroRpc && SEM_PROVA.has(e.codigo))) this.recusada()
    return r
  }
}

export function useOperacaoUnica(): OperacaoUnica {
  const ref = useRef<OperacaoUnica | null>(null)
  ref.current ??= new OperacaoUnica()
  return ref.current
}

/** Valor em centavos inteiros, para a chave (0,1 + 0,2 e 0,3 são o mesmo valor). */
export const centavosDaChave = (v: number) => Math.round(v * 100)
