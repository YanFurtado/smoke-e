// fiscal-sincronizar-rtc (FS-07): copia CST, cClassTrib e NCM vigentes da calculadora da Receita
// (versão fixa, rede interna) para public.tabelas_rtc e grava a versão. Chamado pelo pg_cron uma vez
// por dia (cabeçalho com o segredo do cron) ou pelo HOST › Fiscal (usuário com fiscal.configurar).
import type { SincronizarSaida } from '../fiscal-comum/contrato.ts'
import { statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { erro } from '../fiscal-comum/http.ts'
import { validarSincronizar } from '../fiscal-comum/validar.ts'

export type BuscarCalculadora = (caminho: string) => Promise<{ status: number; corpo: unknown }>

export interface ItemTabela {
  codigo: string
  descricao: string | null
  vigencia_inicio: string | null
  vigencia_fim: string | null
  dados: unknown
}

function texto(v: unknown): string | null {
  return v === undefined || v === null || v === '' ? null : String(v)
}

/** Normaliza um item da calculadora; a chave do código muda de tabela para tabela. */
export function normalizar(item: unknown, chaves: string[]): ItemTabela | null {
  if (!item || typeof item !== 'object') return null
  const o = item as Record<string, unknown>
  const codigo = chaves.map((k) => texto(o[k])).find((x) => x !== null) ?? null
  if (!codigo) return null
  return {
    codigo,
    descricao: texto(o.descricao) ?? texto(o.descricaoSituacaoTributaria),
    vigencia_inicio: texto(o.inicioVigencia) ?? texto(o.dataInicioVigencia),
    vigencia_fim: texto(o.fimVigencia) ?? texto(o.dataFimVigencia),
    dados: o,
  }
}

/** Data de hoje no fuso da loja (America/Recife), AAAA-MM-DD. */
export function hojeNoServidor(agora: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
}

export async function sincronizar(
  deps: Deps,
  corpo: unknown,
  calc: BuscarCalculadora,
  peloCron: boolean,
): Promise<{ status: number; corpo: unknown }> {
  const v = validarSincronizar(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })
  if (!peloCron) {
    if (!(await deps.usuario())) return erro(401, 'não autenticado')
    if (!v.valor.loja_id) return erro(422, 'loja_id obrigatório na chamada manual')
    // config_fiscal já exige fiscal.configurar e a loja do usuário.
    const ok = await deps.rpcUsuario('config_fiscal', { p_loja_id: v.valor.loja_id })
    if (ok.error) return erro(statusDoErroRpc(ok.error), ok.error.message)
  }
  const data = v.valor.data ?? hojeNoServidor(deps.agora())
  const base = '/calculadora/dados-abertos'

  const [ver, cst, cclass, ncm] = await Promise.all([
    calc(`${base}/versao`),
    calc(`${base}/situacoes-tributarias/cbs-ibs?data=${data}`),
    calc(`${base}/classificacoes-tributarias/cbs-ibs?data=${data}`),
    calc(`${base}/ncm/vigentes?data=${data}`),
  ])
  const falhas = [ver, cst, cclass, ncm].filter((r) => r.status !== 200)
  if (falhas.length) return erro(502, 'calculadora da Receita indisponível', { erros: falhas.map((f) => `HTTP ${f.status}`) })

  const versao = ver.corpo as Record<string, unknown>
  const lista = (x: unknown) => (Array.isArray(x) ? x : [])
  const tabelas = {
    cst: lista(cst.corpo).map((i) => normalizar(i, ['codigo', 'cst', 'codigoSituacaoTributaria'])).filter(Boolean),
    cclass_trib: lista(cclass.corpo).map((i) => normalizar(i, ['codigo', 'cClassTrib', 'codigoClassificacaoTributaria'])).filter(Boolean),
    ncm: lista(ncm.corpo).map((i) => normalizar(i, ['ncm', 'codigo', 'codigoNcm'])).filter(Boolean),
  }
  if (!tabelas.cst.length || !tabelas.cclass_trib.length) {
    return erro(502, 'calculadora devolveu tabelas vazias: nada foi gravado')
  }

  const versaoDb = texto(versao.versaoDb) ?? 'desconhecida'
  const gravou = await deps.rpcServico<{ cst: number; cclass_trib: number; ncm: number }>('fiscal_gravar_tabelas_rtc', {
    p_versao: {
      versao: versaoDb,
      versao_app: texto(versao.versaoApp),
      data_versao_db: texto(versao.dataVersaoDb),
      descricao: texto(versao.descricaoVersaoDb),
      data_referencia: data,
    },
    p_tabelas: tabelas,
  })
  if (gravou.error || !gravou.data) return erro(500, 'falha ao gravar as tabelas', { erros: [gravou.error?.message ?? 'sem retorno'] })

  const saida: SincronizarSaida = {
    versao: versaoDb,
    versao_app: texto(versao.versaoApp) ?? '',
    data_versao_db: texto(versao.dataVersaoDb),
    cst: gravou.data.cst,
    cclass_trib: gravou.data.cclass_trib,
    ncm: gravou.data.ncm,
  }
  return { status: 200, corpo: saida }
}
