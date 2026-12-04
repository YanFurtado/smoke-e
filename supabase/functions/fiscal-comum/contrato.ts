// Contrato das Edge Functions fiscais (entrada e saída). Documentação: ./README.md.
// Sem dependência de Deno nem de npm: é importado pelos handlers e pelos testes (Vitest).

/** Erro padronizado de todas as funções fiscais. `erros` traz a lista para a tela mostrar de uma vez. */
export interface ErroFiscal {
  erro: string
  erros?: string[]
  /** Código estável para a interface decidir o que fazer (ex.: 'transmissao_desligada'). */
  codigo?: string
}

// ---------------------------------------------------------------- fiscal-emitir
export interface EmitirEntrada {
  /** Linha em public.nfce criada por finalizar_venda / importar_dav_nfce (série do terminal, P8). */
  nfce_id: string
  /** FS-06: sem resposta da SEFAZ, o caixa pede a emissão em contingência (tpEmis 9). */
  contingencia?: { motivo: string } | null
}

export type SituacaoNfce =
  | 'autorizada' | 'rejeitada' | 'denegada' | 'contingencia' | 'sem_resposta' | 'recusada_antes_da_sefaz'

export interface EmitirSaida {
  nfce_id: string
  situacao: SituacaoNfce
  serie: number
  numero: number
  chave: string | null
  protocolo: string | null
  cstat: string | null
  motivo: string | null
  /** Caminhos no Storage (bucket `fiscal`); o caixa baixa o DANFE para imprimir na térmica. */
  xml_path: string | null
  danfe_path: string | null
  tp_emis: 1 | 9
  avisos: string[]
}

// ---------------------------------------------------------------- fiscal-transmitir (FS-06, N05)
export interface TransmitirEntrada {
  nfce_id: string
}

export interface TransmitirSaida {
  nfce_id: string
  /**
   * autorizada: a SEFAZ autorizou a nota que saiu em contingência (XML e DANFE no bucket). contingencia: continua na fila (sem resposta, ou
   * a SEFAZ recusou: vale o cstat e o motivo, a nota NÃO muda de situação até o contador definir o que fazer). denegada e cancelada: o que a
   * consulta achou na SEFAZ.
   */
  situacao: 'autorizada' | 'contingencia' | 'denegada' | 'cancelada'
  cstat: string
  motivo: string
  protocolo: string | null
  /** A SEFAZ respondeu e recusou a nota (rejeição): fica em contingência, com o motivo. */
  recusada?: boolean
  xml_path?: string | null
  danfe_path?: string | null
  dh_emi?: string
  avisos?: string[]
  venda_estornada?: boolean
}

// ---------------------------------------------------------------- fiscal-consultar
export interface ConsultarEntrada {
  nfce_id: string
}

export interface ConsultarSaida {
  nfce_id: string
  situacao: 'autorizada' | 'cancelada' | 'denegada' | 'nao_encontrada' | 'outra' | 'sem_resposta'
  cstat: string
  motivo: string
  protocolo: string | null
  /** Autorizada: o procNFe e o DANFE montados com o XML assinado que ficou guardado (bucket `fiscal`). */
  xml_path?: string | null
  danfe_path?: string | null
  /** dhEmi do XML autorizado (gravado em nfce.dh_emi). */
  dh_emi?: string
  avisos?: string[]
  /** Nota achada cancelada na SEFAZ: o evento do sistema foi registrado e a venda estornada (fiscal_registrar_evento). */
  venda_estornada?: boolean
}

// ---------------------------------------------------------------- fiscal-cancelar
export interface CancelarEntrada {
  nfce_id: string
  /** 15 a 255 caracteres (N06). */
  justificativa: string
  /** Token de `autorizar('fiscal.cancelar_nfce', ...)` quando o operador não tem a permissão (senha do supervisor). */
  token_autorizacao?: string | null
  /** 110112: cancelamento por substituição (NFC-e emitida em substituição a esta). */
  chave_substituta?: string | null
}

export interface CancelarSaida {
  nfce_id: string
  evento_id: string
  cancelada: boolean
  tipo_evento: '110111' | '110112'
  cstat: string
  motivo: string
  protocolo: string | null
  xml_evento_path: string | null
  /** cStat 573 (duplicidade de evento): o cancelamento já estava registrado e a consulta pela chave confirmou. */
  ja_cancelada?: boolean
}

// ---------------------------------------------------------------- fiscal-inutilizar
export interface InutilizarEntrada {
  loja_id: string
  serie: number
  numero_inicial: number
  numero_final: number
  justificativa: string
  token_autorizacao?: string | null
}

export interface InutilizarSaida {
  inutilizacao_id: string
  inutilizada: boolean
  cstat: string
  motivo: string
  protocolo: string | null
  xml_path: string | null
}

// ---------------------------------------------------------------- fiscal-sincronizar-rtc (FS-07)
export interface SincronizarEntrada {
  /** Chamada manual pelo HOST › Fiscal (usuário com fiscal.configurar). O pg_cron não manda corpo. */
  loja_id?: string
  /** Data de referência das tabelas (padrão: hoje no servidor). */
  data?: string
}

export interface SincronizarSaida {
  versao: string
  versao_app: string
  data_versao_db: string | null
  cst: number
  cclass_trib: number
  ncm: number
}

// ---------------------------------------------------------------- RPCs que as funções chamam
// Assinaturas propostas em pdv/pedidos-banco/fiscal-0800.sql (o pdv-banco aplica).

/** fiscal_preparar_emissao(p_nfce_id, p_contingencia jsonb) — como o usuário (confere loja e nfce.vender). */
export interface PreparoEmissao {
  nfce_id: string
  loja_id: string
  loja_codigo: string
  serie: number
  numero: number
  /** Corpo para o nfe-service, sem certificado nem CSC. */
  payload: Record<string, unknown>
  /**
   * PEDIDO ao pdv-banco: situação e chave da nota LIDAS SOB A TRAVA do preparo (hoje o handler lê antes, como o usuário, e a leitura
   * pode ficar velha). Quando o banco devolver, o handler passa a usar estes.
   */
  nfce_situacao?: string
  nfce_chave?: string | null
}

/** fiscal_segredos_loja(p_loja_id) — só service_role. Nunca volta para o navegador. */
export interface SegredosLoja {
  certificado_path: string | null
  certificado_senha: string | null // cifrada ("v1:...")
  csc: string | null // cifrado ("v1:...")
  csc_id: string | null
}

/** fiscal_preparar_evento(p_nfce_id, p_tipo, p_justificativa, p_token) — como o usuário. */
export interface PreparoEvento {
  evento_id: string | null
  nfce_id: string
  loja_id: string
  loja_codigo: string
  ambiente: 1 | 2
  emitente: { cnpj: string; razao: string; uf: string }
  chave: string
  protocolo: string | null
}

/** fiscal_preparar_inutilizacao(...) — como o usuário. */
export interface PreparoInutilizacao {
  inutilizacao_id: string
  loja_id: string
  loja_codigo: string
  ambiente: 1 | 2
  emitente: { cnpj: string; razao: string; uf: string }
}

/** Mapa forma da loja → tPag (o banco usa o mesmo na montagem do payload). */
export const TPAG_POR_TIPO: Record<string, string> = {
  dinheiro: '01',
  credito: '03',
  debito: '04',
  pix: '17',
  credito_cliente: '05',
  prazo: '05', // a confirmar com o contador
  vale: '12',
  outro: '99',
}
