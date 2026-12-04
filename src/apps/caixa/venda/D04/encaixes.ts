// Pontos de encaixe da D04 com telas que chegam noutras instâncias ou na Onda 2 (a D03 já entra direto). Cada uma entra sozinha
// quando a pasta dela é juntada (import.meta.glob); até lá, a D04 usa o substituto indicado.
import type { ComponentType } from 'react'

/** D06 · Cancelar item com senha quando a configuração pede (src/apps/caixa/venda/D06/index.ts, export CancelarItem). */
export interface ItemParaCancelar {
  id: string
  numero: number
  descricao: string
  quantidade: number
  unitario: number
}
export interface PropsCancelarD06 {
  item: ItemParaCancelar
  /** true se cancelou (a D04 relê o cupom). */
  aoConcluir: (cancelou: boolean) => void
}
// Sem a D06: Sim/Não da moldura e cancelar_item sem senha.
export const CancelarD06: ComponentType<PropsCancelarD06> | null =
  Object.values(import.meta.glob<{ CancelarItem?: ComponentType<PropsCancelarD06> }>('../D06/index.ts', { eager: true }))[0]
    ?.CancelarItem ?? null

/**
 * N01/N02 · modo NFC-e (src/apps/caixa/fiscal/N01/index.ts). A venda no Cupom fiscal é esta mesma tela em /caixa/nfce: o cupom ganha a
 * série e o próximo número, o CPF na nota e a faixa das vendas aguardando a SEFAZ; ao finalizar, a N02 emite no lugar da D10.
 * Sem a pasta da N01, o modo NFC-e cai no que havia antes (venda fica "aguardando autorização", sem emissão).
 */
export interface NfceEmitidaD04 {
  serie: number
  numero: number
  situacao: 'autorizada' | 'contingencia'
}
export type ComoFechouEmissao = 'emitida' | 'aguardando' | 'cancelada'
export interface PropsEmitindoNfce {
  aberta: boolean
  nfceId: string
  vendaId: string
  aoEmitida?: (r: NfceEmitidaD04) => void
  aoFechar: (como: ComoFechouEmissao) => void
}
export interface RetomadaNfce {
  nfceId: string
  vendaId: string
  serie: number
  numero: number
}
export interface PropsFaixaNfce {
  terminalId: string
  /** Muda quando uma venda fecha ou a janela de emissão fecha: a faixa lê a lista de novo. */
  versao: number
  documento: string | null
  aoDefinirCpf: (documento: string | null) => Promise<void>
  aoRetomar: (n: RetomadaNfce) => void
  className?: string
}
export interface ProximaNfce {
  serie: number
  numero: number
}
export interface EncaixeNfce {
  JanelaEmitindoNfce: ComponentType<PropsEmitindoNfce>
  FaixaNfce: ComponentType<PropsFaixaNfce>
  proximaDoTerminal: (terminalId: string) => Promise<ProximaNfce | null>
  tituloDoCupom: (p: ProximaNfce | null) => string
  documentoDaNota: (cpfNaNota: string | null | undefined, documentoCliente: string | null | undefined) => { rotulo: string; texto: string } | null
  definirCpf: (vendaId: string, documento: string | null) => Promise<void>
}
export const NfceFiscal: EncaixeNfce | null = Object.values(import.meta.glob<EncaixeNfce>('../../fiscal/N01/index.ts', { eager: true }))[0] ?? null
