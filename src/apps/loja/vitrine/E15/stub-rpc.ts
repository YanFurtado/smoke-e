/*
  Stub da validação do link do colaborador (ECO-01 no onda0/banco). Trocar pela função tipada de
  src/lib/rpc/ quando o pdv-banco publicar. Assinatura pedida:

    public.eco_colaborador_do_link(p_loja text, p_link text)
      returns table (id uuid, nome text)
      security definer, execute para anon

  - p_loja: código da loja ('PNZ' ou 'LEM'); p_link: o identificador do link (hoje o login do usuário,
    ^[a-z0-9._-]{2,40}$, ex.: 'carla').
  - Devolve uma linha só se o usuário existe, está ativo, pode vender pelo site e é da loja (ou das duas
    lojas, loja_id nulo). Senão, nenhuma linha. Nada além de id e nome curto sai para o público.
  - O pedido do site grava o id do colaborador; a RPC do pedido valida de novo no servidor.
*/

export interface ColaboradorDoLink {
  id: string
  nome: string
}

/* Dados de exemplo do protótipo (TEAM em smokehouse-ecommerce/src/app.js) e uma inativa para teste */
const EXEMPLO: Array<ColaboradorDoLink & { loja: 'PNZ' | 'LEM'; link: string; ativo: boolean }> = [
  { id: '00000000-0000-4000-8000-00000000c001', nome: 'Carla', loja: 'PNZ', link: 'carla', ativo: true },
  { id: '00000000-0000-4000-8000-00000000c002', nome: 'João', loja: 'PNZ', link: 'joao', ativo: true },
  { id: '00000000-0000-4000-8000-00000000c003', nome: 'Bia', loja: 'LEM', link: 'bia', ativo: true },
  { id: '00000000-0000-4000-8000-00000000c004', nome: 'Rafa', loja: 'PNZ', link: 'rafa', ativo: false },
]

export async function colaboradorDoLink(loja: string, link: string): Promise<ColaboradorDoLink | null> {
  const c = EXEMPLO.find((x) => x.loja === loja && x.link === link && x.ativo)
  return c ? { id: c.id, nome: c.nome } : null
}
