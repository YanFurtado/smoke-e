// Configuração dos equipamentos deste aparelho.
//
// Duas fontes, nesta ordem de força:
// 1. O que foi gravado NESTE aparelho (app instalado: arquivo dispositivos.json
//    na pasta do app; navegador: localStorage). O terminal pode trocar a
//    impressora da loja (comentário de `configuracoes` no banco).
// 2. HOST › Configurações › Equipamentos (por loja): `impressora_cupom`,
//    `impressora_danfe` e `gaveta`, em texto (ver `interpretarEquipamento`).
//
// O terminal configurado (Terminal 01 ou 02) também fica aqui: o app instalado
// abre direto nele.

import { ehAppInstalado, invocarApp } from './ambiente'
import type { Codificacao } from './escpos/codificacao'

export type DestinoFisico =
  /** Impressora instalada no Windows (fila do Windows, modo RAW). Só no app. */
  | { tipo: 'windows'; nome: string }
  /** Impressora de rede, "IP:porta" (porta 9100 se omitida). Só no app. */
  | { tipo: 'rede'; endereco: string }
  /** Porta serial, ex.: COM3. Só no app. */
  | { tipo: 'serial'; porta: string; baud?: number }
  /** Impressora USB pareada no navegador (WebUSB). */
  | { tipo: 'webusb'; vendorId: number; productId: number; serial?: string }
  /** Porta serial pareada no navegador (Web Serial). */
  | { tipo: 'webserial'; usbVendorId?: number; usbProductId?: number; baud?: number }
  /** Impressão do sistema (diálogo do navegador ou da janela do app), em HTML 80 mm. */
  | { tipo: 'sistema' }

export type PapelImpressora = 'cupom' | 'danfe'

export interface ConfigGaveta {
  /** false = loja sem gaveta ligada à impressora. */
  ligada: boolean
  /** Pino do conector RJ-11 (2 na maioria). */
  pino: 2 | 5
  /** Tempo do pulso em ms. */
  pulsoMs: number
}

export interface ConfigDispositivos {
  colunas: number
  codificacao: Codificacao
  impressoras: Partial<Record<PapelImpressora, DestinoFisico>>
  /** A gaveta fica ligada na impressora do cupom. */
  gaveta: ConfigGaveta
  /** Terminal deste aparelho (id de `terminais`). O app instalado abre direto nele. */
  terminalId?: string
  lojaId?: string
}

export const CONFIG_PADRAO: ConfigDispositivos = {
  colunas: 48,
  codificacao: 'cp850',
  impressoras: {},
  gaveta: { ligada: true, pino: 2, pulsoMs: 50 },
}

const CHAVE_NAVEGADOR = 'smoke.dispositivos'

/** Partes locais (deste aparelho), sem o que veio da loja. */
let local: Partial<ConfigDispositivos> = {}
/** Equipamentos da loja (HOST), já interpretados. */
let daLoja: Partial<ConfigDispositivos> = {}
let carregado = false

/**
 * Lê o texto de HOST › Equipamentos:
 * - "windows:Nome da impressora" ou só "Nome da impressora"
 * - "rede:192.168.0.50" ou "rede:192.168.0.50:9100"
 * - "serial:COM3" ou "serial:COM3@115200"
 * - "sistema" (impressão do navegador)
 * Vazio ou nulo = sem impressora configurada.
 */
export function interpretarEquipamento(texto: string | null | undefined): DestinoFisico | undefined {
  const t = texto?.trim()
  if (!t) return undefined
  const [prefixo, ...resto] = t.split(':')
  const valor = resto.join(':').trim()
  switch (prefixo.toLowerCase()) {
    case 'windows':
      return valor ? { tipo: 'windows', nome: valor } : undefined
    case 'rede':
      return valor ? { tipo: 'rede', endereco: valor } : undefined
    case 'serial': {
      if (!valor) return undefined
      const [porta, baud] = valor.split('@')
      return baud ? { tipo: 'serial', porta, baud: Number(baud) } : { tipo: 'serial', porta }
    }
    case 'sistema':
      return { tipo: 'sistema' }
    default:
      return { tipo: 'windows', nome: t }
  }
}

/** Texto de HOST › Equipamentos › Gaveta: "pino2" (padrão), "pino5" ou "nenhuma". */
export function interpretarGaveta(texto: string | null | undefined): Partial<ConfigGaveta> | undefined {
  const t = texto?.trim().toLowerCase()
  if (!t) return undefined
  if (t === 'nenhuma' || t === 'sem gaveta' || t === 'desligada') return { ligada: false }
  if (t.includes('5')) return { ligada: true, pino: 5 }
  return { ligada: true, pino: 2 }
}

/** Grava os equipamentos da loja (linha de `configuracoes`), sem tocar no que é deste aparelho. */
export function aplicarEquipamentosDaLoja(cfg: {
  impressora_cupom?: string | null
  impressora_danfe?: string | null
  gaveta?: string | null
}): ConfigDispositivos {
  const impressoras: ConfigDispositivos['impressoras'] = {}
  const cupom = interpretarEquipamento(cfg.impressora_cupom)
  const danfe = interpretarEquipamento(cfg.impressora_danfe)
  if (cupom) impressoras.cupom = cupom
  if (danfe) impressoras.danfe = danfe
  const gaveta = interpretarGaveta(cfg.gaveta)
  daLoja = { impressoras, ...(gaveta ? { gaveta: { ...CONFIG_PADRAO.gaveta, ...gaveta } } : {}) }
  return configAtual()
}

function mesclar(...partes: Partial<ConfigDispositivos>[]): ConfigDispositivos {
  const r: ConfigDispositivos = { ...CONFIG_PADRAO, impressoras: {}, gaveta: { ...CONFIG_PADRAO.gaveta } }
  for (const p of partes) {
    const { impressoras, gaveta, ...resto } = p
    Object.assign(r, resto)
    if (impressoras) r.impressoras = { ...r.impressoras, ...impressoras }
    if (gaveta) r.gaveta = { ...r.gaveta, ...gaveta }
  }
  return r
}

/** Configuração em vigor: padrão < loja < este aparelho. */
export function configAtual(): ConfigDispositivos {
  return mesclar(daLoja, local)
}

function lerNavegador(): Partial<ConfigDispositivos> {
  try {
    const bruto = globalThis.localStorage?.getItem(CHAVE_NAVEGADOR)
    return bruto ? (JSON.parse(bruto) as Partial<ConfigDispositivos>) : {}
  } catch {
    return {}
  }
}

/** Lê a configuração deste aparelho (arquivo do app ou localStorage). Chame na moldura, uma vez. */
export async function carregarConfig(): Promise<ConfigDispositivos> {
  if (ehAppInstalado()) {
    const doArquivo = await invocarApp<Partial<ConfigDispositivos> | null>('ler_config_local').catch(() => null)
    local = doArquivo ?? {}
  } else {
    local = lerNavegador()
  }
  carregado = true
  return configAtual()
}

export function configCarregada(): boolean {
  return carregado
}

/** Grava neste aparelho (só o que foi passado muda). */
export async function salvarConfig(parcial: Partial<ConfigDispositivos>): Promise<ConfigDispositivos> {
  const novo: Partial<ConfigDispositivos> = {
    ...local,
    ...parcial,
    ...(parcial.impressoras ? { impressoras: { ...local.impressoras, ...parcial.impressoras } } : {}),
    ...(parcial.gaveta ? { gaveta: { ...CONFIG_PADRAO.gaveta, ...local.gaveta, ...parcial.gaveta } } : {}),
  }
  if (ehAppInstalado()) {
    await invocarApp('salvar_config_local', { config: novo })
  } else {
    try {
      globalThis.localStorage?.setItem(CHAVE_NAVEGADOR, JSON.stringify(novo))
    } catch {
      // aba anônima sem armazenamento: vale só até recarregar
    }
  }
  local = novo
  return configAtual()
}

/** Terminal gravado neste aparelho, se houver. */
export function terminalDoAparelho(): string | undefined {
  return configAtual().terminalId
}

/** Só para testes: volta tudo ao padrão. */
export function _zerarConfig() {
  local = {}
  daLoja = {}
  carregado = false
}
