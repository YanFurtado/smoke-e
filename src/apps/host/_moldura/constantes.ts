// Valores fixos do HOST usados pela moldura e pelo H01.

/** Versão do sistema mostrada no rodapé do menu e no H01 (versão da especificação). */
export const VERSAO_SISTEMA = '1.2.02'

/** Cores dos aplicativos (pdv/02-direcao-visual.md). Aparecem só no ponto, no botão principal, no foco e na aba. */
export const APPS_TOPO = [
  { chave: 'dav', nome: 'Frente de caixa', cor: '#256d45', para: '/caixa', permissao: 'caixa.vender' },
  // O caixa decide como abre no modo NFC-e; até o pdv-venda fechar a rota, vai com ?modo=nfce.
  { chave: 'nfce', nome: 'Cupom fiscal', cor: '#1b6670', para: '/caixa?modo=nfce', permissao: 'nfce.vender' },
  { chave: 'host', nome: 'Retaguarda', cor: '#134a52', para: '/host', permissao: 'host.acessar' },
] as const

export function textoLoja(loja: { sigla: string; cidade: string | null; uf?: string }, comUf = false): string {
  if (!loja.cidade) return `Loja ${loja.sigla}`
  return `Loja ${loja.sigla} · ${loja.cidade}${comUf && loja.uf ? `-${loja.uf}` : ''}`
}
