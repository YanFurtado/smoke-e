// Valores fixos do HOST usados pela moldura e pelo H01.
import type { AppPdv } from '@/ui'

/** Versão do sistema mostrada no rodapé do menu e no H01 (versão da especificação). */
export const VERSAO_SISTEMA = '1.2.02'

/**
 * Endereço de cada aplicativo nas abas do topo. O caixa decide como abre no modo NFC-e;
 * até o pdv-venda fechar a rota, o Cupom fiscal vai com ?modo=nfce.
 */
export const HREF_APPS: Record<AppPdv, string> = {
  dav: '/caixa',
  nfce: '/caixa?modo=nfce',
  host: '/host',
}

export function textoLoja(loja: { sigla: string; cidade: string | null; uf?: string }, comUf = false): string {
  if (!loja.cidade) return `Loja ${loja.sigla}`
  return `Loja ${loja.sigla} · ${loja.cidade}${comUf && loja.uf ? `-${loja.uf}` : ''}`
}
