// NFC-e rejeitada fictícia (testes, página de teste e capturas), como a tela usa e como o PostgREST devolve.
import type { NotaRejeitada } from './dados'

export const NFCE_ID = '00000000-0000-4000-8000-000000004823'
export const VENDA_ID = '00000000-0000-4000-8000-0000000000a1'

const ITENS = [
  ['006264', 'Seda Zomo King Size Brown', 2, '48131000', null, '5102', '102'],
  ['004120', 'Papelito Marrom c/ Piteira + Bandeja', 1, '48131000', null, '5102', '102'],
  ['002210', 'Isqueiro Clipper Largo Estampado', 1, '96131000', null, '5102', '102'],
  ['005514', 'Essência Zomo Love 66 50 g', 2, '24039990', '0400200', '5405', '500'],
  ['007702', 'Piteira de vidro Squadafum 6 mm', 1, '96140099', null, '5102', '102'],
] as const

export const NOTA: NotaRejeitada = {
  id: NFCE_ID,
  vendaId: VENDA_ID,
  serie: 1,
  numero: 4823,
  situacao: 'rejeitada',
  chave: '26261100000000000000650010000048231381933372',
  vendaSituacao: 'aguardando_autorizacao',
  cstat: '778',
  xmotivo: 'Rejeição: Informado NCM inexistente [nItem:005]',
  respondidaEm: '2026-11-24T17:42:52-03:00',
  uf: 'PE',
  itens: ITENS.map(([codigo, descricao, quantidade, ncm, cest, cfop, csosn], k) => ({ nItem: k + 1, codigo, descricao, quantidade, ncm, cest, cfop, csosn })),
}

export function notaRest(n: NotaRejeitada = NOTA) {
  return {
    id: n.id, venda_id: n.vendaId, serie: n.serie, numero: n.numero, situacao: n.situacao, chave: n.chave, cstat: n.cstat, xmotivo: n.xmotivo,
    atualizado_em: n.respondidaEm, loja: { uf: n.uf },
    venda: {
      situacao: n.vendaSituacao,
      itens: n.itens.map((i) => ({
        codigo: Number(i.codigo), descricao: i.descricao, quantidade: i.quantidade, cancelado: false, criado_em: `2026-11-24T17:3${i.nItem}:00-03:00`,
        produto: { ncm: i.ncm, cest: i.cest, cfop: i.cfop, csosn: i.csosn },
      })),
    },
  }
}
