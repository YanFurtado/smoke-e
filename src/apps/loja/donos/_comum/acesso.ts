/*
  Quem entra no painel dos donos. As chaves são as do catálogo do banco (src/lib/rpc/README.md):
  - loja.painel: painel dos donos (visão geral, financeiro, equipe, agenda, ajustes). Padrão: Administrador.
  - loja.pedidos: pedidos do site (O04 e O05). Padrão: Administrador, Gerente e Supervisor de caixa.
  - loja.equipe: gravar colaboradores, tarefas e pagar comissões. Padrão: Administrador e Gerente.
  A permissão no cliente só esconde; quem barra de verdade é a RPC no banco.
*/
import { caminhosDonos } from './caminhos'

export const PERMISSAO = {
  painel: 'loja.painel',
  pedidos: 'loja.pedidos',
  equipe: 'loja.equipe',
} as const

type Tem = (chave: string) => boolean

/** Entra no painel quem tem o painel inteiro ou, pelo menos, os pedidos do site. */
export function podeUsarPainel(tem: Tem): boolean {
  return tem(PERMISSAO.painel) || tem(PERMISSAO.pedidos)
}

// Só caminho interno do painel (nada de URL externa, //, barra invertida, "..", espaço ou a própria tela de entrar).
const DESTINO_INTERNO = /^\/loja\/donos\/[A-Za-z0-9._~%!$&'()*+,;=:@/-]+(?:[?#].*)?$/

/** Primeira tela de quem acabou de entrar: a visão geral com o painel; só os pedidos sem ele. */
export function telaInicial(tem: Tem): string {
  return tem(PERMISSAO.painel) ? caminhosDonos.visaoGeral : caminhosDonos.pedidos
}

/** Para onde ir depois de entrar: o `volta` se for caminho interno do painel; senão a tela inicial de quem entrou. */
export function destinoDepoisDeEntrar(volta: string | null, tem: Tem): string {
  if (!volta || !DESTINO_INTERNO.test(volta)) return telaInicial(tem)
  const caminho = volta.split(/[?#]/)[0]
  if (/[\\\s]/.test(volta) || /%2f|%5c|%2e/i.test(caminho) || caminho.includes('//')) return telaInicial(tem)
  if (caminho.split('/').some((p) => p === '..' || p === '.')) return telaInicial(tem)
  return volta
}
