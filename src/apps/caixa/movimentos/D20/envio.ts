// D20 · envio seguro de sangria e suprimento. As RPCs sangria e suprimento não aceitam p_uuid_local (pedido de
// idempotência no relatório), então a janela:
//   1. trava o duplo envio de forma síncrona (useRef), antes de qualquer estado do React;
//   2. quando a resposta se perde (sem conexão, erro do servidor), NÃO repete o envio: relê o caixa no banco e só
//      afirma que gravou se o movimento está lá, e só libera o botão quando a leitura respondeu.
import { ErroRpc } from '@/lib/rpc'

export interface MovimentoLido {
  id: string
  tipo: string
  valor: number
  justificativa: string | null
  destino: string | null
}

export interface MovimentoEsperado {
  tipo: 'sangria' | 'suprimento'
  valor: number
  justificativa: string
  /** 'conta_banco' | 'pagamento_fornecedor' na sangria; null no suprimento. */
  destino: string | null
}

/**
 * A resposta não diz se o banco gravou: sem conexão, erro do servidor ou falha que nem chegou a ser do banco.
 * Recusa de regra (valor, justificativa, gaveta, conta, caixa fechado, senha) é resposta certa: não gravou.
 */
export function respostaIncerta(e: unknown): boolean {
  if (e instanceof ErroRpc) return e.codigo === 'sem_conexao' || e.codigo === 'erro_servidor'
  return true
}

const centavos = (n: number) => Math.round(n * 100)

/**
 * O movimento que este envio gravou, entre os do caixa: o que não existia antes da janela abrir e tem o mesmo
 * tipo, valor, justificativa e destino. Os do caixa são só deste operador neste terminal, então o par
 * "não existia antes" + "mesmos dados" identifica o envio sem ambiguidade.
 */
export function acharMovimentoGravado(lidos: readonly MovimentoLido[], antes: ReadonlySet<string>, esperado: MovimentoEsperado): MovimentoLido | undefined {
  return lidos.find(
    (m) =>
      !antes.has(m.id) &&
      m.tipo === esperado.tipo &&
      centavos(m.valor) === centavos(esperado.valor) &&
      (m.justificativa ?? '').trim() === esperado.justificativa.trim() &&
      (m.destino ?? null) === esperado.destino,
  )
}
