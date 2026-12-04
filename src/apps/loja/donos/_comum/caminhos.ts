/*
  URLs do painel dos donos (O01 a O08). Use estas funções em vez de montar a string na tela.
  O01 (entrar) fica em /loja/donos, o mesmo endereço que o rodapé da loja já usa (caminhoLoja.donos).
*/
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'

export const caminhosDonos = {
  /** O01 Entrar */
  entrar: caminhoLoja.donos,
  /** O02 Visão geral */
  visaoGeral: `${caminhoLoja.donos}/visao-geral`,
  /** O03 Financeiro */
  financeiro: `${caminhoLoja.donos}/financeiro`,
  /** O04 Pedidos */
  pedidos: `${caminhoLoja.donos}/pedidos`,
  /** O05 Pedido aberto (a lista do O04 com o pedido por cima) */
  pedido: (pedidoId: string) => `${caminhoLoja.donos}/pedidos/${encodeURIComponent(pedidoId)}`,
  /** O06 Equipe */
  equipe: `${caminhoLoja.donos}/equipe`,
  /** O07 Agenda */
  agenda: `${caminhoLoja.donos}/agenda`,
  /** O08 Ajustes */
  ajustes: `${caminhoLoja.donos}/ajustes`,
} as const
