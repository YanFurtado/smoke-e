// H25 · leituras e gravações. Regras de banco por RPC (src/lib/rpc); segredos (CSC, certificado e
// senha) só pelas Edge Functions fiscal-* (o navegador manda uma vez, nunca recebe de volta).
import { agora, configFiscal, ErroRpc, paraErroRpc, salvarConfigFiscal } from '@/lib/rpc'
import { supabase } from '@/lib/supabase/cliente'
import { lerConfig, type ConfigFiscal } from './regras'

export interface VersaoTabelas {
  versao: string
  dataVersao: string | null
  sincronizadoEm: string
}

/** Versão das tabelas RTC em uso (tabelas_rtc_versoes, 0810). null = ainda não sincronizada. */
export async function versaoTabelas(): Promise<VersaoTabelas | null> {
  const { data, error } = await supabase
    .from('tabelas_rtc_versoes')
    .select('versao, data_versao_db, sincronizado_em')
    .order('sincronizado_em', { ascending: false })
    .limit(1)
  if (error) throw paraErroRpc(error)
  const v = data?.[0]
  return v ? { versao: v.versao, dataVersao: v.data_versao_db, sincronizadoEm: v.sincronizado_em } : null
}

export async function carregarConfig(lojaId: string): Promise<ConfigFiscal> {
  return lerConfig(lojaId, await configFiscal({ p_loja_id: lojaId }))
}

/** Data de hoje no fuso da loja, pela hora do servidor. */
export async function hojeNoServidor(): Promise<string> {
  const iso = await agora()
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

export interface Contingencia {
  maisAntiga: string | null
}

export async function contingenciaMaisAntiga(lojaId: string): Promise<Contingencia> {
  const { data, error } = await supabase
    .from('nfce')
    .select('dh_cont, dh_emi')
    .eq('loja_id', lojaId)
    .eq('situacao', 'contingencia')
    .order('criado_em', { ascending: true })
    .limit(1)
  if (error) throw paraErroRpc(error)
  const n = data?.[0] as { dh_cont: string | null; dh_emi: string | null } | undefined
  return { maisAntiga: n?.dh_cont ?? n?.dh_emi ?? null }
}

export interface UltimaInutilizacao {
  serie: number
  numero: number
  criadoEm: string
}

export async function ultimaInutilizacao(lojaId: string): Promise<UltimaInutilizacao | null> {
  const { data, error } = await supabase
    .from('inutilizacoes')
    .select('serie, numero_final, criado_em')
    .eq('loja_id', lojaId)
    .eq('situacao', 'homologada')
    .order('criado_em', { ascending: false })
    .limit(1)
  if (error) throw paraErroRpc(error)
  const i = data?.[0] as { serie: number; numero_final: number; criado_em: string } | undefined
  return i ? { serie: i.serie, numero: i.numero_final, criadoEm: i.criado_em } : null
}

/** Ambiente e opção IBS/CBS. O CSC NÃO vai por aqui (salvar_config_fiscal gravaria em texto claro). */
export async function salvarConfig(lojaId: string, dados: { ambiente: 1 | 2; ibscbs_opcao: 'dentro_das' | 'por_fora' }): Promise<void> {
  await salvarConfigFiscal({ p_loja_id: lojaId, p_dados: dados })
}

/** Chama uma Edge Function fiscal e traduz o erro padronizado ({ erro, erros }). */
export async function chamarFuncao<T>(nome: string, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo })
  if (!error) return data as T
  let mensagem = 'Serviço fiscal indisponível. Tente de novo'
  let detalhe: string | undefined
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) {
    const j = (await ctx.json().catch(() => null)) as { erro?: string; erros?: string[]; codigo?: string } | null
    if (j?.erro) mensagem = j.erro
    if (j?.erros?.length) detalhe = j.erros.join(' · ')
    // codigo estável (ex.: senha_supervisor) para a tela decidir o próximo passo
    if (j?.codigo) throw new ErroRpc(j.codigo, detalhe ? `${mensagem}: ${detalhe}` : mensagem, error.message)
  }
  throw new ErroRpc(`funcao_${nome}`, detalhe ? `${mensagem}: ${detalhe}` : mensagem, error.message)
}

export interface RetornoCertificado {
  titular: string | null
  validade: string | null
}

/** Envia o .pfx e a senha à função fiscal-segredos: ela cifra a senha no nfe-service, confere o
 * certificado e guarda o arquivo no bucket privado. Nada disso volta para a tela. */
export async function enviarCertificado(lojaId: string, arquivo: File, senha: string, token: string | null = null): Promise<RetornoCertificado> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return await chamarFuncao<RetornoCertificado>('fiscal-segredos', {
    acao: 'certificado',
    loja_id: lojaId,
    pfx_base64: btoa(bin),
    senha,
    ...(token ? { token_autorizacao: token } : {}),
  })
}

/** token: de autorizar('fiscal.configurar', ...) quando quem está logado não tem a permissão (0820). */
export async function enviarCsc(lojaId: string, cscId: string, csc: string, token: string | null = null): Promise<void> {
  await chamarFuncao('fiscal-segredos', { acao: 'csc', loja_id: lojaId, csc_id: cscId, csc, ...(token ? { token_autorizacao: token } : {}) })
}

export async function atualizarTabelas(lojaId: string): Promise<{ versao: string }> {
  return await chamarFuncao('fiscal-sincronizar-rtc', { loja_id: lojaId })
}

export async function inutilizar(
  lojaId: string,
  v: { serie: number; numero_inicial: number; numero_final: number; justificativa: string },
): Promise<{ inutilizada: boolean; motivo: string }> {
  return await chamarFuncao('fiscal-inutilizar', { loja_id: lojaId, ...v })
}
