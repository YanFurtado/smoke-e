import type { ConfigDispositivos, DestinoFisico, PapelImpressora } from '../config'
import type { Documento } from '../documento/documento'

export type TipoSaida = 'app' | 'navegador' | 'webusb' | 'webserial' | 'memoria'

export interface TrabalhoImpressao {
  documento: Documento
  papel: PapelImpressora
  /** Destino já resolvido (impressora do cupom ou do DANFE). */
  destino: DestinoFisico
  config: ConfigDispositivos
}

/**
 * Uma forma de pôr o documento no papel. Trocável: o resto da biblioteca não
 * sabe se o cupom foi por Tauri, WebUSB, Web Serial ou pelo diálogo do navegador.
 */
export interface Saida {
  readonly tipo: TipoSaida
  /** Resolve quando o trabalho foi entregue (à impressora ou ao diálogo de impressão). */
  imprimir(trabalho: TrabalhoImpressao): Promise<void>
  /** Pulso da gaveta. Ausente quando esta saída não consegue abrir a gaveta (navegador). */
  pulsoGaveta?(destino: DestinoFisico, config: ConfigDispositivos): Promise<void>
}
