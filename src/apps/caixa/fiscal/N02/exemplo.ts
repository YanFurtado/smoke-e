// NFC-e fictícia da N02 (testes, página de teste e capturas): a venda 7 itens, Pix + Dinheiro, R$ 95,00, CPF na nota, como a tela da prévia.
import type { NotaEmitida } from '../_comum/emissao'

export const NFCE_ID = '00000000-0000-4000-8000-000000004823'
export const VENDA_ID = '00000000-0000-4000-8000-0000000000a1'
export const CHAVE = '26261100000000000000650010000048231381933372'

/** Como o banco devolve a nota logo depois do finalizar_venda: pendente, sem chave. */
export const NOTA_PENDENTE: NotaEmitida = {
  id: NFCE_ID,
  vendaId: VENDA_ID,
  serie: 1,
  numero: 4823,
  situacao: 'pendente',
  chave: null,
  protocolo: null,
  cstat: null,
  xmotivo: null,
  tpEmis: 1,
  ambiente: 2,
  dhEmi: null,
  dhRecbto: null,
  dhCont: null,
  motivoContingencia: null,
  valorTotal: 95,
  danfePath: null,
  xmlPath: null,
  transmitindoDesde: null,
  vendaSituacao: 'aguardando_autorizacao',
  uf: 'PE',
  lojaSigla: 'PNZ',
  cliente: 'Mariana Albuquerque',
  documento: '12345678909',
}

export const NOTA_AUTORIZADA: NotaEmitida = {
  ...NOTA_PENDENTE,
  situacao: 'autorizada',
  chave: CHAVE,
  protocolo: '126260019482317',
  cstat: '100',
  xmotivo: 'Autorizado o uso da NF-e',
  dhEmi: '2026-11-24T17:42:51-03:00',
  dhRecbto: '2026-11-24T17:42:53-03:00',
  danfePath: 'PNZ/2026/11/26261100000000000000650010000048231381933372-danfe.pdf',
  xmlPath: 'PNZ/2026/11/26261100000000000000650010000048231381933372-nfce.xml',
  vendaSituacao: 'finalizada',
}

export const NOTA_CONTINGENCIA: NotaEmitida = {
  ...NOTA_PENDENTE,
  situacao: 'contingencia',
  chave: CHAVE,
  tpEmis: 9,
  dhEmi: '2026-11-24T17:42:51-03:00',
  dhCont: '2026-11-24T17:42:51-03:00',
  motivoContingencia: 'SEFAZ-PE sem resposta',
  danfePath: 'PNZ/2026/11/26261100000000000000650010000048231381933372-danfe.pdf',
  vendaSituacao: 'finalizada',
}

export const NOTA_PENDENTE_COM_CHAVE: NotaEmitida = { ...NOTA_PENDENTE, chave: CHAVE, xmotivo: 'serviço fiscal sem resposta' }

export const NOTA_REJEITADA: NotaEmitida = {
  ...NOTA_PENDENTE,
  situacao: 'rejeitada',
  chave: CHAVE,
  cstat: '778',
  xmotivo: 'Rejeição: Informado NCM inexistente [nItem:005]',
}

/** Como o PostgREST devolve a mesma nota (public.nfce com a venda e a loja dentro), para os testes de ponta a ponta. */
export function notaRest(n: NotaEmitida) {
  return {
    id: n.id,
    venda_id: n.vendaId,
    serie: n.serie,
    numero: n.numero,
    situacao: n.situacao,
    chave: n.chave,
    protocolo: n.protocolo,
    cstat: n.cstat,
    xmotivo: n.xmotivo,
    tp_emis: n.tpEmis,
    ambiente: n.ambiente,
    dh_emi: n.dhEmi,
    dh_recbto: n.dhRecbto,
    dh_cont: n.dhCont,
    motivo_contingencia: n.motivoContingencia,
    valor_total: n.valorTotal,
    danfe_path: n.danfePath,
    xml_path: n.xmlPath,
    transmitindo_desde: n.transmitindoDesde,
    loja: { uf: n.uf, codigo: n.lojaSigla },
    venda: { situacao: n.vendaSituacao, cpf_na_nota: n.documento, cliente: n.cliente ? { nome: n.cliente, documento: n.documento } : null },
  }
}
