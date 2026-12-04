// Notas fictícias da N04 (testes, vitrine e capturas), no formato que a tela usa e no que o PostgREST devolve.
import type { DetalheNota, NotaLista } from './regras'

const chave = (fim: string) => `26261100000000000000650010000${fim}`.slice(0, 44)

export const NOTAS: NotaLista[] = [
  { id: '00000000-0000-4000-8000-000000004823', serie: 1, numero: 4823, situacao: 'autorizada', chave: chave('048231381933372'), dhEmi: '2026-11-24T17:42:51-03:00', dhCont: null, total: 95, cliente: 'Mariana Albuquerque', cpf: '12345678909', temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000001207', serie: 2, numero: 1207, situacao: 'autorizada', chave: chave('012071495582330'), dhEmi: '2026-11-24T17:38:00-03:00', dhCont: null, total: 23, cliente: null, cpf: null, temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000004822', serie: 1, numero: 4822, situacao: 'autorizada', chave: chave('048221381854181'), dhEmi: '2026-11-24T17:31:00-03:00', dhCont: null, total: 289, cliente: 'Rafael Coelho Nunes', cpf: null, temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000001206', serie: 2, numero: 1206, situacao: 'contingencia', chave: chave('012069495503140'), dhEmi: '2026-11-24T17:20:00-03:00', dhCont: '2026-11-24T17:20:00-03:00', total: 44, cliente: null, cpf: null, temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000004821', serie: 1, numero: 4821, situacao: 'autorizada', chave: chave('048211381774997'), dhEmi: '2026-11-24T17:05:00-03:00', dhCont: null, total: 480, cliente: 'Tabacaria do Porto Ltda', cpf: '11222333000181', temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000004820', serie: 1, numero: 4820, situacao: 'cancelada', chave: chave('048201381695801'), dhEmi: '2026-11-24T16:52:00-03:00', dhCont: null, total: 32, cliente: 'João Victor Sampaio', cpf: null, temXml: true, temDanfe: true },
  { id: '00000000-0000-4000-8000-000000001205', serie: 2, numero: 1205, situacao: 'rejeitada', chave: chave('012051495423955'), dhEmi: '2026-11-24T16:40:00-03:00', dhCont: null, total: 39.9, cliente: 'Larissa Menezes', cpf: null, temXml: false, temDanfe: false },
  { id: '00000000-0000-4000-8000-000000004819', serie: 1, numero: 4819, situacao: 'autorizada', chave: chave('048191381616617'), dhEmi: '2026-11-24T16:31:00-03:00', dhCont: null, total: 18, cliente: null, cpf: null, temXml: true, temDanfe: true },
]

export const DETALHE: DetalheNota = {
  protocolo: '126260019482317',
  motivo: null,
  operador: 'Arthur',
  terminal: 'Terminal 01',
  desconto: 5,
  tributosAprox: 29.83,
  pagamentos: [
    { forma: 'Pix', valor: 45 },
    { forma: 'Dinheiro', valor: 60 },
  ],
  itens: [
    { nItem: 1, descricao: 'Seda Zomo King Size Brown', quantidade: 2, precoUnitario: 5, total: 10, vCbs: 0.09, vIbs: 0.01, pCbs: 0.9, pIbsUf: 0.1 },
    { nItem: 2, descricao: 'Papelito Marrom c/ Piteira + Bandeja', quantidade: 1, precoUnitario: 15, total: 15, vCbs: 0.13, vIbs: 0.01, pCbs: 0.9, pIbsUf: 0.1 },
    { nItem: 3, descricao: 'Isqueiro Clipper Largo Estampado', quantidade: 1, precoUnitario: 14, total: 14, vCbs: 0.13, vIbs: 0.01, pCbs: 0.9, pIbsUf: 0.1 },
    { nItem: 4, descricao: 'Essência Zomo Love 66 50 g', quantidade: 2, precoUnitario: 18, total: 36, vCbs: 0.32, vIbs: 0.04, pCbs: 0.9, pIbsUf: 0.1 },
    { nItem: 5, descricao: 'Piteira de vidro Squadafum 6 mm', quantidade: 1, precoUnitario: 25, total: 25, vCbs: 0.22, vIbs: 0.03, pCbs: 0.9, pIbsUf: 0.1 },
  ],
}

/** As mesmas notas como o PostgREST devolve a leitura de nfce (para o e2e). */
export function notasRest() {
  return NOTAS.map((n) => ({
    id: n.id, serie: n.serie, numero: n.numero, situacao: n.situacao, chave: n.chave, dh_emi: n.dhEmi, dh_cont: n.dhCont, valor_total: n.total,
    xml_path: n.temXml ? `PNZ/2026/11/${n.chave}-nfce.xml` : null, danfe_path: n.temDanfe ? `PNZ/2026/11/${n.chave}-danfe.pdf` : null,
    venda: { cpf_na_nota: n.cpf, cliente: n.cliente ? { nome: n.cliente, documento: null } : null },
  }))
}

export function detalheRest() {
  const d = DETALHE
  return {
    protocolo: d.protocolo, xmotivo: null, tributos_aprox: d.tributosAprox,
    venda: {
      id: 'v1', desconto_valor: d.desconto, terminal: { nome: d.terminal }, operador: { nome: d.operador },
      itens: d.itens.map((i) => ({ id: `i${i.nItem}`, descricao: i.descricao, quantidade: i.quantidade, preco_unitario: i.precoUnitario, total: i.total, cancelado: false, criado_em: `2026-11-24T17:4${i.nItem}:00-03:00` })),
      pagamentos: d.pagamentos.map((p) => ({ valor: p.valor, ativo: true, forma: { nome: p.forma } })),
    },
  }
}

export function tributosRest() {
  return DETALHE.itens.map((i) => ({ n_item: i.nItem, v_cbs: i.vCbs, v_ibs: i.vIbs, p_cbs: i.pCbs, p_ibs_uf: i.pIbsUf }))
}
