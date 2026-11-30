// Pontos de encaixe da D04 com telas que chegam noutras instâncias ou na Onda 2. Cada uma entra sozinha
// quando a pasta dela é juntada (import.meta.glob); até lá, a D04 usa o substituto indicado.
import type { ComponentType } from 'react'

/** D03 · Busca de produto (src/apps/caixa/venda/D03/index.ts, export BuscaProduto). */
export interface ProdutoEscolhido {
  id: string
  codigo_formatado?: string
  descricao?: string
  foto_path?: string | null
}
export interface PropsBuscaD03 {
  aberta: boolean
  termoInicial?: string
  aoEscolher: (produto: ProdutoEscolhido, quantidade: number) => void
  aoFechar: () => void
  selecionarTexto?: boolean
  aoCancelarItem?: (numero: number) => void
  aoMenu?: () => void
}
// Sem a D03: Enter num nome mostra o aviso SEM_BUSCA.
export const BuscaD03: ComponentType<PropsBuscaD03> | null =
  Object.values(import.meta.glob<{ BuscaProduto?: ComponentType<PropsBuscaD03> }>('../D03/index.ts', { eager: true }))[0]
    ?.BuscaProduto ?? null
export const SEM_BUSCA = 'Busca por nome ainda não disponível: use o código de barras ou o cadastro'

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

/** D11 · Menu principal (F11 e ☰): src/apps/caixa/venda/D11/Menu.tsx, default export com { aoFechar }. */
export interface PropsMenuD11 {
  aoFechar: () => void
}
const menu = Object.values(import.meta.glob<{ default: ComponentType<PropsMenuD11> }>('../D11/Menu.tsx'))[0]
export const carregarMenuD11 = menu ?? null
