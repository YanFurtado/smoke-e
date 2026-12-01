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
