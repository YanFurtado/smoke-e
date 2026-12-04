// N05 · fila de contingência: leitura das notas em 'contingencia' (tabela nfce com RLS por loja) e "Transmitir agora" pela função
// fiscal-transmitir. Nada de certificado, CSC ou XML assinado passa pelo navegador: a função faz tudo no servidor.
import { ErroRpc, paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { ordemDaFila } from './regras'

export interface NotaDaFila {
  id: string
  serie: number
  numero: number
  chave: string | null
  dhEmi: string | null
  dhCont: string | null
  total: number
  /** Resposta da SEFAZ a uma transmissão anterior que a recusou. A emissão em contingência não grava cStat. */
  cstat: string | null
  xmotivo: string | null
  ambiente: number
  motivoContingencia: string | null
}

interface Linha {
  id: string
  serie: number
  numero: number
  chave: string | null
  dh_emi: string | null
  dh_cont: string | null
  valor_total: number
  cstat: string | null
  xmotivo: string | null
  ambiente: number
  motivo_contingencia: string | null
}

const COLUNAS = 'id, serie, numero, chave, dh_emi, dh_cont, valor_total, cstat, xmotivo, ambiente, motivo_contingencia'

/** As notas da loja que continuam em contingência (ainda não transmitidas), a mais antiga primeiro. */
export async function listarFila(lojaId: string): Promise<NotaDaFila[]> {
  const { data, error } = await supabase.from('nfce').select(COLUNAS).eq('loja_id', lojaId).eq('situacao', 'contingencia').order('dh_cont', { ascending: true, nullsFirst: false }).limit(200)
  if (error) throw paraErroRpc(error)
  const notas = ((data ?? []) as unknown as Linha[]).map<NotaDaFila>((n) => ({
    id: n.id,
    serie: n.serie,
    numero: Number(n.numero),
    chave: n.chave,
    dhEmi: n.dh_emi,
    dhCont: n.dh_cont,
    total: Number(n.valor_total),
    cstat: n.cstat,
    xmotivo: n.xmotivo,
    ambiente: n.ambiente,
    motivoContingencia: n.motivo_contingencia,
  }))
  return ordemDaFila(notas)
}

export interface RespostaTransmissao {
  situacao: 'autorizada' | 'contingencia' | 'denegada' | 'cancelada'
  cstat: string
  motivo: string
  protocolo: string | null
  /** A SEFAZ recusou: a nota continua em contingência. */
  recusada?: boolean
  avisos?: string[]
}

export type ResultadoTransmissao =
  | { tipo: 'autorizada'; resposta: RespostaTransmissao }
  /** denegada ou cancelada na SEFAZ: a nota saiu da fila, o caso é do supervisor/contador. */
  | { tipo: 'encerrada'; resposta: RespostaTransmissao }
  | { tipo: 'recusada'; resposta: RespostaTransmissao }
  /** SEFAZ sem resposta (504): a nota fica na fila, tenta de novo. */
  | { tipo: 'sem_resposta'; motivo: string }
  | { tipo: 'erro'; motivo: string; codigo?: string }

/** Lê o corpo de erro da função (supabase-js põe a Response em error.context). */
async function corpoDoErro(error: unknown): Promise<{ status: number; erro?: string; codigo?: string; erros?: string[] }> {
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) {
    const j = (await ctx.json().catch(() => null)) as { erro?: string; codigo?: string; erros?: string[] } | null
    return { status: ctx.status, ...(j ?? {}) }
  }
  return { status: 0 }
}

/** "Transmitir agora" uma nota (FS-06): a função consulta a chave na SEFAZ antes de transmitir o XML guardado. Nunca lança por resposta da SEFAZ. */
export async function transmitirAgora(nfceId: string): Promise<ResultadoTransmissao> {
  const { data, error } = await supabase.functions.invoke('fiscal-transmitir', { body: { nfce_id: nfceId } })
  if (!error) {
    const r = data as RespostaTransmissao
    if (r.situacao === 'autorizada') return { tipo: 'autorizada', resposta: r }
    if (r.situacao === 'denegada' || r.situacao === 'cancelada') return { tipo: 'encerrada', resposta: r }
    return { tipo: 'recusada', resposta: r }
  }
  const c = await corpoDoErro(error)
  const motivo = [c.erro, ...(c.erros ?? [])].filter(Boolean).join(': ') || 'Serviço fiscal indisponível. Tente de novo'
  if (c.status === 504 || c.codigo === 'sem_resposta') return { tipo: 'sem_resposta', motivo }
  return { tipo: 'erro', motivo, codigo: c.codigo }
}

/** Mensagem de erro de leitura para a tela. */
export function mensagemDeErro(e: unknown): string {
  return e instanceof ErroRpc || e instanceof Error ? e.message : 'Não foi possível ler a fila. Tente de novo'
}
