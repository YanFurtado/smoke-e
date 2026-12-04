/*
  URLs da área do colaborador (C01 a C07). Fica dentro de /loja/colaborador/... e não leva a sigla na URL:
  quem decide a loja é a sessão do PIN. Use estas funções em vez de montar a string na tela.
  Nenhum caminho aqui tem 3 letras no primeiro nível (a moldura da loja lê o primeiro pedaço como sigla).
*/
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'

const base = caminhoLoja.colaborador

export const caminhoColaborador = {
  /** C01 Entrar (PIN) */
  entrar: base,
  /** C02 Início */
  inicio: `${base}/inicio`,
  /** C03 Pedidos; ?filtro=ativos|sem|concluidos|cancelados|todos e ?pedido=<código> abre o pedido */
  pedidos: `${base}/pedidos`,
  /** C04 Venda no balcão (abre por cima da C03) */
  balcao: `${base}/pedidos/balcao`,
  /** C05 Estoque */
  estoque: `${base}/estoque`,
  /** C06 Link e QR */
  link: `${base}/link`,
  /** C07 Comissões */
  comissoes: `${base}/comissoes`,
} as const

/** O destino de depois do PIN só vale dentro da área do colaborador (nada de redirecionar para fora). */
export function destinoSeguro(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  return valor === base || valor.startsWith(`${base}/`) ? valor : null
}
