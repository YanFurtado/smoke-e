// Respostas HTTP, CORS e o cliente do nfe-service. Sem Deno: testado no Vitest.
import type { ErroFiscal } from './contrato.ts'

export function cabecalhosCors(origemPermitida: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origemPermitida,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function json(status: number, corpo: unknown, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

export function erro(status: number, mensagem: string, extra: Omit<ErroFiscal, 'erro'> = {}): { status: number; corpo: ErroFiscal } {
  return { status, corpo: { erro: mensagem, ...extra } }
}

export interface RespostaServico {
  status: number
  corpo: Record<string, unknown>
}

export interface ConfigServico {
  url: string
  token: string
  timeoutMs: number
}

/**
 * Chama o nfe-service na rede interna. Nunca registra o corpo (leva o certificado e segredos
 * cifrados). Timeout ou rede fora viram status 0, para quem chamou decidir (pendente/contingência).
 */
export async function chamarServico(
  cfg: ConfigServico,
  rota: string,
  corpo: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<RespostaServico> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), cfg.timeoutMs)
  try {
    const r = await fetchImpl(`${cfg.url.replace(/\/$/, '')}${rota}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: ctl.signal,
    })
    let dados: Record<string, unknown> = {}
    try {
      dados = (await r.json()) as Record<string, unknown>
    } catch {
      dados = { erro: `resposta inválida do nfe-service (HTTP ${r.status})` }
    }
    return { status: r.status, corpo: dados }
  } catch (e) {
    const abortado = e instanceof Error && e.name === 'AbortError'
    return { status: 0, corpo: { erro: abortado ? 'nfe-service sem resposta (tempo esgotado)' : 'nfe-service fora do ar' } }
  } finally {
    clearTimeout(t)
  }
}

/** Compara o segredo do cron sem atalho por tamanho de prefixo. Segredo vazio nunca confere. */
export function segredoConfere(recebido: string | null, esperado: string): boolean {
  if (!recebido || esperado.length < 32 || recebido.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < esperado.length; i++) dif |= recebido.charCodeAt(i) ^ esperado.charCodeAt(i)
  return dif === 0
}

/** Converte base64 em bytes (para subir XML/DANFE no Storage). */
export function deBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Converte bytes em base64 sem estourar a pilha com arquivos de alguns KB (o .pfx). */
export function paraBase64(bytes: Uint8Array): string {
  let bin = ''
  const passo = 0x8000
  for (let i = 0; i < bytes.length; i += passo) {
    bin += String.fromCharCode(...bytes.subarray(i, i + passo))
  }
  return btoa(bin)
}

/** Pasta do Storage: <loja>/<ano>/<mês>/<chave>-<tipo>.<ext>, com a data do servidor. */
export function caminhoArquivo(loja: string, agora: Date, chave: string, tipo: string, ext: 'xml' | 'pdf'): string {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit' })
    .formatToParts(agora)
  const ano = partes.find((p) => p.type === 'year')?.value ?? '0000'
  const mes = partes.find((p) => p.type === 'month')?.value ?? '00'
  return `${loja}/${ano}/${mes}/${chave}-${tipo}.${ext}`
}

/** Carimbo de uma tentativa (UTC, até o milissegundo): AAAAMMDDhhmmssmmm. */
export function carimbo(agora: Date): string {
  return agora.toISOString().replace(/\D/g, '').slice(0, 17)
}

/** Pasta dos XMLs assinados de cada tentativa de emissão (um arquivo por tentativa, nunca sobrescreve). */
export function pastaXmlsPendentes(loja: string): string {
  return `${loja}/pendentes`
}

/**
 * XML assinado de UMA tentativa: <loja>/pendentes/<chave>-<carimbo>-assinado.xml. Cada tentativa tem o seu (a data de emissão muda a
 * cada tentativa e o digest com ela). Sem data na pasta, para a consulta achar pela chave. Se a SEFAZ autorizou alguma delas, o
 * procNFe se monta com a que casar: a consulta manda todas.
 */
export function caminhoXmlPendente(loja: string, chave: string, carimboDaTentativa: string): string {
  return `${pastaXmlsPendentes(loja)}/${chave}-${carimboDaTentativa}-assinado.xml`
}

/** A nota vale na SEFAZ, mas o arquivo autorizado não entrou no armazenamento (a guarda do XML é obrigação da loja). */
export const AVISO_XML_NAO_GUARDADO = 'A nota está autorizada, mas o XML autorizado não foi guardado: consulte a nota de novo para recuperar o arquivo'
export const AVISO_NAO_GRAVOU_NO_BANCO = 'A SEFAZ autorizou a nota, mas o sistema não conseguiu registrar: tente de novo em instantes'
