// Marca de "baixa incerta": guarda, por cliente e parcelas, que um Confirmar baixa saiu e a resposta não voltou (ou ainda
// está a caminho). F5, voltar à ficha, abrir a mesma baixa de novo ou outra aba abrem a H15 sabendo disso e conferem o servidor
// antes de liberar outro Confirmar. Fica em localStorage, não em sessionStorage, porque sessionStorage não atravessa abas.
// Sem armazenamento (modo privado, bloqueado): cai para a memória da página, que pelo menos cobre "voltar à ficha".
import type { FotoParcela } from './regras'

export interface MarcaIncerta {
  /** A chave de idempotência da baixa que saiu: a releitura que não achar nada continua com ela. */
  chave: string
  em: number
  /** Nome de quem deu a baixa: os recibos contados são dele. */
  usuario: string
  recibosAntes: number
  parcelas: FotoParcela[]
}

/** Depois de um dia a marca perde o sentido (parcelas mudam por outros motivos). */
const VALIDADE_MS = 24 * 60 * 60 * 1000
const memoria = new Map<string, string>()

const chaveDe = (clienteId: string, tituloIds: string[]) => `pdv:h15:baixa-incerta:${clienteId}:${[...tituloIds].sort().join(',')}`

function armazem(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function gravarMarca(clienteId: string, tituloIds: string[], marca: MarcaIncerta) {
  const k = chaveDe(clienteId, tituloIds)
  const v = JSON.stringify(marca)
  memoria.set(k, v)
  try {
    armazem()?.setItem(k, v)
  } catch {
    /* sem armazenamento: vale a memória */
  }
}

export function lerMarca(clienteId: string, tituloIds: string[]): MarcaIncerta | null {
  const k = chaveDe(clienteId, tituloIds)
  let v: string | null = null
  try {
    v = armazem()?.getItem(k) ?? null
  } catch {
    v = null
  }
  v ??= memoria.get(k) ?? null
  if (!v) return null
  try {
    const m = JSON.parse(v) as MarcaIncerta
    if (!m || typeof m.chave !== 'string' || !Array.isArray(m.parcelas) || Date.now() - m.em > VALIDADE_MS) {
      limparMarca(clienteId, tituloIds)
      return null
    }
    return m
  } catch {
    limparMarca(clienteId, tituloIds)
    return null
  }
}

export function limparMarca(clienteId: string, tituloIds: string[]) {
  const k = chaveDe(clienteId, tituloIds)
  memoria.delete(k)
  try {
    armazem()?.removeItem(k)
  } catch {
    /* nada a limpar */
  }
}

/** Testes: esquece a memória da página (o localStorage o teste limpa). */
export function esquecerMarcasDaMemoria() {
  memoria.clear()
}
