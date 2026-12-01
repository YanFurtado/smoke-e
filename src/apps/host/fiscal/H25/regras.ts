// H25 · regras puras da tela Fiscal (testadas em regras.test.ts). Prazos com a data do servidor.

export interface SerieTerminal {
  terminal: string
  serie: number
  ultimo: number
}

export interface ConfigFiscal {
  lojaId: string
  ambiente: 1 | 2
  cscId: string | null
  temCsc: boolean
  temCertificado: boolean
  certificadoValidade: string | null // AAAA-MM-DD
  certificadoTitular: string | null
  ibscbsOpcao: 'dentro_das' | 'por_fora'
  rtcVersao: string | null
  series: SerieTerminal[]
  contingenciasPendentes: number
  /** 0810 (fiscal_config.producao_liberada_em): sem ele, produção fica travada. */
  producaoLiberadaEm: string | null
  producaoLiberadaPor: string | null
  /** Vendas NFC-e aguardando autorização (P15: rejeitadas ou sem resposta). */
  aguardandoAutorizacao: number
  atualizadoEm: string | null
}

/** Normaliza o jsonb de config_fiscal (0800) e os campos da 0810 quando já existirem. */
export function lerConfig(lojaId: string, j: unknown): ConfigFiscal {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>
  const series = Array.isArray(o.series) ? o.series : []
  return {
    lojaId,
    ambiente: Number(o.ambiente) === 1 ? 1 : 2,
    cscId: typeof o.csc_id === 'string' && o.csc_id ? o.csc_id : null,
    temCsc: o.tem_csc === true,
    temCertificado: o.tem_certificado === true,
    certificadoValidade: typeof o.certificado_validade === 'string' ? o.certificado_validade.slice(0, 10) : null,
    certificadoTitular: typeof o.certificado_titular === 'string' ? o.certificado_titular : null,
    ibscbsOpcao: o.ibscbs_opcao === 'por_fora' ? 'por_fora' : 'dentro_das',
    rtcVersao: typeof o.rtc_versao === 'string' ? o.rtc_versao : null,
    series: series.map((s) => {
      const x = s as Record<string, unknown>
      return { terminal: String(x.terminal ?? ''), serie: Number(x.serie ?? 0), ultimo: Number(x.ultimo ?? 0) }
    }),
    contingenciasPendentes: Number(o.contingencias_pendentes ?? 0),
    producaoLiberadaEm: typeof o.producao_liberada_em === 'string' ? o.producao_liberada_em : null,
    producaoLiberadaPor: typeof o.producao_liberada_por_nome === 'string' ? o.producao_liberada_por_nome : null,
    aguardandoAutorizacao: Number(o.aguardando_autorizacao ?? 0),
    atualizadoEm: typeof o.atualizado_em === 'string' ? o.atualizado_em : null,
  }
}

/** Dias entre hoje (servidor) e a validade; negativo = vencido. */
export function diasRestantes(validade: string, hoje: string): number {
  const a = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10))
  const b = Date.UTC(+validade.slice(0, 4), +validade.slice(5, 7) - 1, +validade.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

export type SituacaoCertificado = 'ausente' | 'valido' | 'vencendo' | 'vencido'

export function situacaoCertificado(c: Pick<ConfigFiscal, 'temCertificado' | 'certificadoValidade'>, hoje: string | null): SituacaoCertificado {
  if (!c.temCertificado || !c.certificadoValidade) return 'ausente'
  if (!hoje) return 'valido'
  const d = diasRestantes(c.certificadoValidade, hoje)
  if (d < 0) return 'vencido'
  return d <= 30 ? 'vencendo' : 'valido'
}

/** O que falta para emitir (faixa "Aguardando certificado e CSC"). */
export function faltas(c: Pick<ConfigFiscal, 'temCertificado' | 'temCsc' | 'cscId'>): string[] {
  const f: string[] = []
  if (!c.temCertificado) f.push('certificado A1')
  if (!c.temCsc || !c.cscId) f.push('CSC')
  return f
}

export function tituloAguardando(f: string[]): string {
  if (f.length === 2) return 'Aguardando certificado e CSC'
  return f[0] === 'CSC' ? 'Aguardando CSC' : 'Aguardando certificado'
}

/** CSC: código alfanumérico que a SEFAZ gera (16 a 36 caracteres); id com até 6 dígitos. */
export function validarCsc(id: string, codigo: string): Record<'id' | 'codigo', string | undefined> {
  return {
    id: /^\d{1,6}$/.test(id.trim()) ? undefined : 'Id com até 6 dígitos',
    codigo: /^[A-Za-z0-9-]{16,36}$/.test(codigo.trim()) ? undefined : 'Código com 16 a 36 letras e números',
  }
}

export function idCsc6(id: string): string {
  return id.trim().padStart(6, '0')
}

export interface ErrosInutilizar {
  serie?: string
  de?: string
  ate?: string
  justificativa?: string
}

export function validarInutilizacao(
  v: { serie: string; de: string; ate: string; justificativa: string },
  series: SerieTerminal[],
): ErrosInutilizar {
  const e: ErrosInutilizar = {}
  const serie = series.find((s) => String(s.serie) === v.serie.trim())
  if (!serie) e.serie = 'Série de um terminal da loja'
  const de = Number(v.de.replace(/\D/g, ''))
  const ate = Number(v.ate.replace(/\D/g, ''))
  if (!de) e.de = 'Número inicial'
  if (!ate || ate < de) e.ate = 'Maior ou igual ao inicial'
  else if (serie && ate > serie.ultimo) e.ate = `Só até o último usado (${serie.ultimo})`
  if (v.justificativa.trim().length < 15) e.justificativa = 'Pelo menos 15 caracteres'
  return e
}

/** Próximo número formatado como na prévia: 000.001.248. */
export function numeroNota(n: number): string {
  return String(n).padStart(9, '0').replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3')
}

/** P5 (provisório até o contador confirmar produto a produto): o que o cadastro sugere. */
export const REGRAS_P5 = [
  { produtos: 'Cigarros, charutos e cigarrilhas', ncm: '2402', csosn: '500', cfop: '5405', cest: 'Obrigatório' },
  { produtos: 'Fumo', ncm: '2403', csosn: '500', cfop: '5405', cest: 'Obrigatório' },
  { produtos: 'Acessórios (sedas, isqueiros, piteiras, narguilé, essências)', ncm: 'Demais', csosn: '102', cfop: '5102', cest: 'Não' },
] as const
