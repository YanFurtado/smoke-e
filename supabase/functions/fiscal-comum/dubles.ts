// Dublê de Deps para os testes: guarda as chamadas e responde o que o teste mandar.
import type { Deps, RetornoRpc } from './deps.ts'
import type { RespostaServico } from './http.ts'

export interface Chamada {
  tipo: 'rpcUsuario' | 'rpcServico' | 'servico' | 'gravar' | 'baixar'
  nome: string
  args: unknown
}

export interface OpcoesDuble {
  usuario?: { id: string } | null
  rpc?: Record<string, RetornoRpc<unknown>>
  servico?: Record<string, RespostaServico>
  arquivos?: Record<string, Uint8Array>
  /** true = o armazenamento recusa toda gravação. */
  gravarFalha?: boolean
  /** Linha devolvida por lerComoUsuario('nfce', ...): situação, chave e o retorno anterior da nota. Padrão: pendente, sem chave. */
  nfce?: { situacao: string; chave: string | null; cstat?: string | null; xmotivo?: string | null; xml_path?: string | null } | null
  /** Último evento de cancelamento da nota (eventoDeCancelamento). */
  evento?: { id: string; situacao: string } | null
}

export function duble(op: OpcoesDuble = {}): Deps & { chamadas: Chamada[]; gravados: Record<string, Uint8Array> } {
  const chamadas: Chamada[] = []
  const gravados: Record<string, Uint8Array> = {}
  const rpc = <T>(tipo: 'rpcUsuario' | 'rpcServico') => async (nome: string, args: Record<string, unknown>) => {
    chamadas.push({ tipo, nome, args })
    return (op.rpc?.[nome] ?? { data: {}, error: null }) as RetornoRpc<T>
  }
  return {
    chamadas,
    gravados,
    usuario: async () => (op.usuario === undefined ? { id: 'u1' } : op.usuario),
    rpcUsuario: rpc('rpcUsuario'),
    rpcServico: rpc('rpcServico'),
    lerComoUsuario: async <T,>(tabela: string) => {
      if (tabela === 'nfce') return (op.nfce === undefined ? { situacao: 'pendente', chave: null, cstat: null, xmotivo: null } : op.nfce) as T
      return null
    },
    baixar: async (bucket, caminho) => {
      chamadas.push({ tipo: 'baixar', nome: `${bucket}/${caminho}`, args: null })
      return op.arquivos?.[`${bucket}/${caminho}`] ?? null
    },
    gravar: async (bucket, caminho, bytes) => {
      chamadas.push({ tipo: 'gravar', nome: `${bucket}/${caminho}`, args: bytes.length })
      if (op.gravarFalha) return false
      gravados[`${bucket}/${caminho}`] = bytes
      return true
    },
    listar: async (bucket, pasta) => Object.keys(op.arquivos ?? {}).filter((k) => k.startsWith(`${bucket}/${pasta}/`)).map((k) => k.slice(bucket.length + 1)),
    eventoDeCancelamento: async () => op.evento ?? null,
    urlAssinada: async (bucket, caminho, segundos) => `https://storage.test/${bucket}/${caminho}?expira=${segundos}`,
    servico: async (rota, corpo) => {
      chamadas.push({ tipo: 'servico', nome: rota, args: corpo })
      return op.servico?.[rota] ?? { status: 0, corpo: { erro: 'sem dublê' } }
    },
    agora: () => new Date('2026-11-30T13:00:00Z'),
  }
}

export const NFCE_ID = '11111111-1111-4111-8111-111111111111'
export const LOJA_ID = '22222222-2222-4222-8222-222222222222'
export const EVENTO_ID = '33333333-3333-4333-8333-333333333333'
export const TOKEN = '44444444-4444-4444-8444-444444444444'
/** Chave fictícia com dígito verificador certo (modelo 65). */
export const CHAVE = '26261111222333000181650010000000011123456788'

export const SEGREDOS = {
  data: { certificado_path: 'PNZ/a1.pfx', certificado_senha: 'v1:cifrada', csc: 'v1:csc', csc_id: '000001' },
  error: null,
}
