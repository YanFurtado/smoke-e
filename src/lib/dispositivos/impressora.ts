// API de impressão e gaveta usada pelas telas (D10, D22, H16, N03…).

import { ehAppInstalado, ErroDispositivo } from './ambiente'
import { configAtual, type ConfigDispositivos, type DestinoFisico, type PapelImpressora } from './config'
import type { Documento } from './documento/documento'
import { saidaApp, destinoDoApp } from './saida/app'
import { saidaNavegador } from './saida/navegador'
import type { Saida, TipoSaida } from './saida/tipos'
import { saidaWebSerial, webSerialDisponivel } from './saida/webserial'
import { saidaWebUsb, webUsbDisponivel } from './saida/webusb'

let saidaForcada: Saida | null = null

/** Troca a saída de todas as impressões (teste, pré-visualização). `null` volta ao automático. */
export function usarSaida(saida: Saida | null) {
  saidaForcada = saida
}

/** Impressora de cada papel. O DANFE usa a do cupom se não tiver a sua. Sem nenhuma, impressão do sistema. */
export function resolverDestino(papel: PapelImpressora, config: ConfigDispositivos = configAtual()): DestinoFisico {
  if (papel === 'danfe') return config.impressoras.danfe ?? config.impressoras.cupom ?? { tipo: 'sistema' }
  return config.impressoras.cupom ?? { tipo: 'sistema' }
}

export function escolherSaida(destino: DestinoFisico): { saida: Saida; aviso?: string } {
  if (saidaForcada) return { saida: saidaForcada }
  if (destinoDoApp(destino)) {
    if (ehAppInstalado()) return { saida: saidaApp }
    return { saida: saidaNavegador, aviso: 'A impressora configurada só é alcançada pelo app instalado. Saiu pela impressão do sistema' }
  }
  if (destino.tipo === 'webusb') {
    if (webUsbDisponivel()) return { saida: saidaWebUsb }
    return { saida: saidaNavegador, aviso: 'Este navegador não tem WebUSB. Saiu pela impressão do sistema' }
  }
  if (destino.tipo === 'webserial') {
    if (webSerialDisponivel()) return { saida: saidaWebSerial }
    return { saida: saidaNavegador, aviso: 'Este navegador não tem Web Serial. Saiu pela impressão do sistema' }
  }
  return { saida: saidaNavegador }
}

export interface ResultadoImpressao {
  saida: TipoSaida
  /** Quando a impressão saiu por um caminho diferente do configurado. */
  aviso?: string
}

/**
 * Imprime um documento na impressora do papel pedido (cupom ou DANFE).
 * Lança `ErroDispositivo` quando a impressora não responde: a tela mostra a
 * mensagem e oferece imprimir de novo.
 */
export async function imprimir(
  documento: Documento,
  opcoes: { papel?: PapelImpressora; vias?: number } = {},
): Promise<ResultadoImpressao> {
  const config = configAtual()
  const papel = opcoes.papel ?? 'cupom'
  const vias = Math.max(1, Math.floor(opcoes.vias ?? 1))
  const destino = resolverDestino(papel, config)
  const { saida, aviso } = escolherSaida(destino)
  const doc = vias === 1 ? documento : repetirVias(documento, vias)
  await saida.imprimir({ documento: doc, papel, destino, config })
  return aviso ? { saida: saida.tipo, aviso } : { saida: saida.tipo }
}

function repetirVias(doc: Documento, vias: number): Documento {
  const termina = doc.blocos[doc.blocos.length - 1]?.tipo === 'corte'
  const uma = termina ? doc.blocos : [...doc.blocos, { tipo: 'avanco' as const, linhas: 2 }, { tipo: 'corte' as const, parcial: true }]
  return { ...doc, blocos: Array.from({ length: vias }, () => uma).flat() }
}

// ---------- gaveta ----------

export interface PagamentoDaVenda {
  /** Tipo da forma (H17): 'dinheiro', 'pix', 'credito', 'debito', 'vale', 'outro'… */
  tipo: string
  valor: number | string
}

export type ResultadoGaveta = 'aberta' | 'sem_dinheiro' | 'sem_gaveta' | 'sem_suporte'

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

/** Regra da especificação: a gaveta abre só quando a venda tem pagamento em dinheiro. */
export function deveAbrirGaveta(pagamentos: readonly PagamentoDaVenda[]): boolean {
  return pagamentos.some((p) => normalizar(p.tipo) === 'dinheiro' && Number(p.valor) > 0)
}

/**
 * Abre a gaveta se houver pagamento em dinheiro. É o único jeito de abrir a
 * gaveta pela biblioteca: não existe botão "abrir gaveta". Chame quando a venda
 * for finalizada (resposta da RPC), mesmo que o operador não imprima o cupom.
 */
export async function abrirGavetaSeDinheiro(pagamentos: readonly PagamentoDaVenda[]): Promise<ResultadoGaveta> {
  if (!deveAbrirGaveta(pagamentos)) return 'sem_dinheiro'
  const config = configAtual()
  if (!config.gaveta.ligada) return 'sem_gaveta'
  const destino = resolverDestino('cupom', config)
  const { saida } = escolherSaida(destino)
  if (!saida.pulsoGaveta) return 'sem_suporte'
  try {
    await saida.pulsoGaveta(destino, config)
  } catch (e) {
    if (e instanceof ErroDispositivo) throw e
    throw new ErroDispositivo('impressora_nao_responde', 'A gaveta não abriu: a impressora do cupom não respondeu', e)
  }
  return 'aberta'
}
