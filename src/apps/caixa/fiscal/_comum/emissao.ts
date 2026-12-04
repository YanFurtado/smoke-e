// Emissão da NFC-e pelo caixa: o que a N02 (venda nova) e a N08 (DAV importado) fazem igual. Um lugar só.
//
//   emitirNfce(nfceId)      lê a nota no banco, chama fiscal-emitir UMA vez (trava por nota) e lê o banco de novo: quem diz
//                           "autorizada" ou "contingência" é o banco, nunca a resposta da função
//   desfechoDaEmissao(r)    o que a resposta da função significa para o caixa (autorizada ou "a N07 assume")
//   urlDanfe(nfceId)        URL assinada (2 min) do DANFE em PDF, pela função fiscal-arquivo
//
// Regras que isto carrega (P15, revisão do N07):
//  - nota 'pendente' COM chave já foi à SEFAZ (ou pode ter ido): nunca reemite daqui, a N07 pede "Consultar na SEFAZ" antes;
//  - nota já autorizada, em contingência, rejeitada ou denegada não chama a função de novo;
//  - qualquer coisa que não seja "o banco diz autorizada/contingência" vira N07, com o motivo, para o caixa nunca ficar preso.
import { ErroRpc, paraErroRpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { emitirDeNovo, type RespostaEmissao } from '../N07/dados'

export type { RespostaEmissao }

export type SituacaoNota = 'pendente' | 'autorizada' | 'contingencia' | 'rejeitada' | 'cancelada' | 'denegada' | 'inutilizada'

/** A NFC-e como o banco guarda (public.nfce, RLS por loja), com o que a venda e a loja acrescentam. */
export interface NotaEmitida {
  id: string
  vendaId: string
  serie: number
  numero: number
  situacao: SituacaoNota | string
  chave: string | null
  protocolo: string | null
  cstat: string | null
  xmotivo: string | null
  /** 1 normal, 9 contingência offline. */
  tpEmis: number
  /** 1 produção, 2 homologação. */
  ambiente: number
  dhEmi: string | null
  dhRecbto: string | null
  dhCont: string | null
  motivoContingencia: string | null
  valorTotal: number
  danfePath: string | null
  xmlPath: string | null
  /** Marca de uma emissão em andamento (outra aba, outro terminal): a função recusa uma segunda. */
  transmitindoDesde: string | null
  vendaSituacao: string
  uf: string
  lojaSigla: string
  cliente: string | null
  /** CPF ou CNPJ na nota (só dígitos). */
  documento: string | null
}

interface Linha {
  id: string
  venda_id: string
  serie: number
  numero: number
  situacao: string
  chave: string | null
  protocolo: string | null
  cstat: string | null
  xmotivo: string | null
  tp_emis: number
  ambiente: number
  dh_emi: string | null
  dh_recbto: string | null
  dh_cont: string | null
  motivo_contingencia: string | null
  valor_total: number
  danfe_path: string | null
  xml_path: string | null
  transmitindo_desde: string | null
  loja: { uf: string; codigo: string } | null
  venda: { situacao: string; cpf_na_nota: string | null; cliente: { nome: string; documento: string | null } | null } | null
}

const COLUNAS =
  'id, venda_id, serie, numero, situacao, chave, protocolo, cstat, xmotivo, tp_emis, ambiente, dh_emi, dh_recbto, dh_cont, motivo_contingencia, valor_total, danfe_path, xml_path, transmitindo_desde, ' +
  'loja:lojas!nfce_loja_id_fkey(uf, codigo), venda:vendas!nfce_venda_id_fkey(situacao, cpf_na_nota, cliente:clientes!vendas_cliente_fk(nome, documento))'

export function deLinha(n: Linha): NotaEmitida {
  return {
    id: n.id,
    vendaId: n.venda_id,
    serie: n.serie,
    numero: Number(n.numero),
    situacao: n.situacao,
    chave: n.chave,
    protocolo: n.protocolo,
    cstat: n.cstat,
    xmotivo: n.xmotivo,
    tpEmis: n.tp_emis,
    ambiente: n.ambiente,
    dhEmi: n.dh_emi,
    dhRecbto: n.dh_recbto,
    dhCont: n.dh_cont,
    motivoContingencia: n.motivo_contingencia,
    valorTotal: Number(n.valor_total),
    danfePath: n.danfe_path,
    xmlPath: n.xml_path,
    transmitindoDesde: n.transmitindo_desde,
    vendaSituacao: n.venda?.situacao ?? '',
    uf: n.loja?.uf ?? '',
    lojaSigla: n.loja?.codigo ?? '',
    cliente: n.venda?.cliente?.nome ?? null,
    documento: n.venda?.cpf_na_nota ?? null, // o do cadastro só vai na nota quando o banco o copia para cpf_na_nota
  }
}

/** Lê a NFC-e no banco (a situação que vale). Lança ErroRpc se não achar ou se a leitura falhar. */
export async function lerNota(nfceId: string): Promise<NotaEmitida> {
  const { data, error } = await supabase.from('nfce').select(COLUNAS).eq('id', nfceId).maybeSingle()
  if (error) throw paraErroRpc(error)
  if (!data) throw new ErroRpc('nfce_inexistente', 'NFC-e não encontrada')
  return deLinha(data as unknown as Linha)
}

/** URL assinada (2 min) do DANFE em PDF, pela função fiscal-arquivo (o bucket é privado). */
export async function urlDanfe(nfceId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('fiscal-arquivo', { body: { nfce_id: nfceId, tipo: 'danfe' } })
  if (error || !(data as { url?: string } | null)?.url) throw new ErroRpc('danfe_indisponivel', 'DANFE indisponível agora. Tente de novo')
  return (data as { url: string }).url
}

export type Desfecho =
  /** Autorizada ou em contingência: a venda segue, DANFE disponível. */
  | { tipo: 'emitida'; situacao: 'autorizada' | 'contingencia' }
  /**
   * Qualquer outra resposta: a N07 assume por cima (emitir de novo, consultar a SEFAZ ou abandonar com a senha do supervisor), para a NFC-e
   * já criada nunca ficar sem caminho. `erros` = lista de cadastro do serviço fiscal; `mensagem` = por que não saiu (sem certificado,
   * transmissão desligada, sem permissão, serviço fiscal fora), mostrada no alto da N07.
   */
  | { tipo: 'rejeicao'; erros?: string[]; mensagem?: string }

/** O que fazer com a resposta da função fiscal-emitir. */
export function desfechoDaEmissao(r: RespostaEmissao): Desfecho {
  if (r.status === 200 && (r.situacao === 'autorizada' || r.situacao === 'contingencia')) return { tipo: 'emitida', situacao: r.situacao }
  if (r.status === 200 && (r.situacao === 'rejeitada' || r.situacao === 'denegada')) return { tipo: 'rejeicao' }
  if (r.status === 422 && r.codigo === 'cadastro') return { tipo: 'rejeicao', erros: r.erros }
  if (r.status === 0 || r.status === 504 || r.situacao === 'sem_resposta') return { tipo: 'rejeicao' }
  const detalhe = [r.erro, ...(r.erros ?? [])].filter(Boolean).join(': ')
  return { tipo: 'rejeicao', mensagem: detalhe || 'Serviço fiscal indisponível. Tente de novo' }
}

export type ResultadoEmissao =
  /** O banco diz autorizada ou contingência. */
  | { tipo: 'emitida'; nota: NotaEmitida }
  /** Cancelada ou inutilizada: não há o que emitir. */
  | { tipo: 'encerrada'; nota: NotaEmitida }
  /** A N07 assume. `nota` é null quando nem a leitura do banco funcionou. */
  | { tipo: 'rejeicao'; nota: NotaEmitida | null; erros?: string[]; mensagem?: string }

export const SEM_LEITURA = 'Não foi possível ler a situação da NFC-e no sistema. Consulte a SEFAZ antes de emitir de novo'
export const DIVERGENCIA = 'A função fiscal disse que a nota foi autorizada, mas o sistema ainda não registrou a autorização. Consulte a SEFAZ antes de emitir de novo'
export const COM_CHAVE = 'Esta NFC-e já foi enviada à SEFAZ e a resposta não chegou. Consulte a SEFAZ antes de emitir de novo'
const SEM_RESPOSTA_DA_FUNCAO = 'A função fiscal não respondeu a tempo. A nota pode ter sido enviada: consulte a SEFAZ antes de emitir de novo'

/** Tempo máximo que o caixa espera a função (ela espera o serviço fiscal, que espera a SEFAZ: até ~60 s). */
export const TEMPO_DA_FUNCAO_MS = 90_000

export interface DepsEmissao {
  lerNota: (nfceId: string) => Promise<NotaEmitida>
  emitir: (nfceId: string) => Promise<RespostaEmissao>
  esperar: (ms: number) => Promise<void>
  tempoDaFuncaoMs: number
  /** Esperas entre as leituras do banco depois da resposta (a leitura pode falhar de passagem). */
  esperasDaLeitura: number[]
}

const padrao: DepsEmissao = {
  lerNota,
  emitir: emitirDeNovo,
  esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
  tempoDaFuncaoMs: TEMPO_DA_FUNCAO_MS,
  esperasDaLeitura: [400, 1200],
}

/** Uma emissão por nota de cada vez neste navegador: janela reaberta ou montada duas vezes espera a mesma, não chama de novo. */
const emCurso = new Map<string, Promise<ResultadoEmissao>>()

/** true enquanto este navegador espera a função fiscal por esta nota. */
export const emitindoAgora = (nfceId: string) => emCurso.has(nfceId)

async function lerComTentativas(d: DepsEmissao, nfceId: string): Promise<NotaEmitida | null> {
  for (let i = 0; ; i++) {
    try {
      return await d.lerNota(nfceId)
    } catch {
      if (i >= d.esperasDaLeitura.length) return null
      await d.esperar(d.esperasDaLeitura[i])
    }
  }
}

const emitidaNoBanco = (n: NotaEmitida) => n.situacao === 'autorizada' || n.situacao === 'contingencia'

/**
 * Emite a NFC-e que o finalizar_venda deixou pendente (venda aguardando autorização). Trava síncrona por nota.
 * Nunca lança: todo desfecho é um ResultadoEmissao.
 */
export function emitirNfce(nfceId: string, deps: Partial<DepsEmissao> = {}): Promise<ResultadoEmissao> {
  const existente = emCurso.get(nfceId)
  if (existente) return existente
  const p = executar(nfceId, { ...padrao, ...deps }).finally(() => emCurso.delete(nfceId))
  emCurso.set(nfceId, p)
  return p
}

async function executar(nfceId: string, d: DepsEmissao): Promise<ResultadoEmissao> {
  // 1) A situação de agora. Sem ela não se emite: a nota pode já ter chave, ou já estar autorizada por outro caminho.
  const antes = await lerComTentativas(d, nfceId)
  if (!antes) return { tipo: 'rejeicao', nota: null, mensagem: SEM_LEITURA }
  if (emitidaNoBanco(antes)) return { tipo: 'emitida', nota: antes }
  if (antes.situacao === 'cancelada' || antes.situacao === 'inutilizada') return { tipo: 'encerrada', nota: antes }
  if (antes.situacao === 'rejeitada' || antes.situacao === 'denegada') return { tipo: 'rejeicao', nota: antes }
  if (antes.situacao === 'pendente' && antes.chave) return { tipo: 'rejeicao', nota: antes, mensagem: COM_CHAVE }

  // 2) Uma chamada à função. Passou do tempo: não afirma nada, o banco decide logo abaixo.
  let resposta: RespostaEmissao
  let temporizador: ReturnType<typeof setTimeout> | undefined
  try {
    resposta = await Promise.race([
      d.emitir(nfceId),
      new Promise<RespostaEmissao>((resolver) => {
        temporizador = setTimeout(() => resolver({ status: 0, erro: SEM_RESPOSTA_DA_FUNCAO }), d.tempoDaFuncaoMs)
      }),
    ])
  } catch (e) {
    resposta = { status: 0, erro: e instanceof Error && e.message ? e.message : SEM_RESPOSTA_DA_FUNCAO }
  } finally {
    clearTimeout(temporizador)
  }
  const desfecho = desfechoDaEmissao(resposta)

  // 3) O banco decide. A função grava a situação (nfce_atualizar) antes de responder; resposta perdida também cai aqui.
  const depois = await lerComTentativas(d, nfceId)
  if (!depois) return { tipo: 'rejeicao', nota: null, mensagem: SEM_LEITURA }
  if (emitidaNoBanco(depois)) return { tipo: 'emitida', nota: depois }
  if (depois.situacao === 'cancelada' || depois.situacao === 'inutilizada') return { tipo: 'encerrada', nota: depois }
  if (desfecho.tipo === 'emitida') return { tipo: 'rejeicao', nota: depois, mensagem: DIVERGENCIA }
  // Sem resposta da função (rede, tempo): a mensagem dela diz por quê (quando ela mesma não traz o motivo).
  const mensagem = desfecho.mensagem ?? (resposta.status === 0 && resposta.erro ? resposta.erro : undefined)
  return { tipo: 'rejeicao', nota: depois, erros: desfecho.erros, mensagem }
}
