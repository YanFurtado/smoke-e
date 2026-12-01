// Nota de exemplo do H12 (a da prévia do FigCraft) para testes, vitrine e capturas. Não entra no app.
import type { XmlCompraLido } from './dados'

const item = (
  n_item: number,
  codigo_fornecedor: string,
  gtin: string | null,
  descricao: string,
  unidade: string,
  quantidade: number,
  valor_unitario: number,
  produto_id: string | null,
  produto: string | null,
): XmlCompraLido['itens'][number] => ({ n_item, codigo_fornecedor, gtin, descricao, unidade, quantidade, valor_unitario, fracionada: quantidade !== Math.trunc(quantidade), produto_id, produto, ligacao: produto_id ? (gtin ? 'gtin' : 'fornecedor') : null, custo_atual: null })

export const NOTA_EXEMPLO: XmlCompraLido = {
  cnpj_emitente: '23456789000110',
  fornecedor_nome: 'Distribuidora Sertão Tabacaria Ltda',
  fornecedor_id: 'forn-1',
  numero: '1245',
  serie: '1',
  chave: '26111123456789000110550010000012451000012458',
  data_emissao: '2026-11-18',
  valor_total: 1473.4,
  ja_importada: false,
  itens: [
    item(1, 'ZOM001', '7898920550018', 'SEDA ZOMO KING SIZE BROWN', 'UN', 120, 2.6, 'prod-6264', 'Seda Zomo King Size Brown'),
    item(2, 'ZOM002', '7898920550025', 'SEDA ZOMO KING SIZE ROSA', 'UN', 60, 2.6, 'prod-6265', 'Seda Zomo King Size Rosa'),
    item(3, 'ZOM510', null, 'ESSENCIA ZOMO STRONG MINT 50G', 'UN', 24, 9.8, 'prod-5510', 'Essência Zomo Strong Mint 50 g'),
    item(4, 'ZOM514', '7898941230111', 'ESSENCIA ZOMO LOVE 66 50G', 'UN', 24, 9.8, 'prod-5514', 'Essência Zomo Love 66 50 g'),
    item(5, 'ZOMCV1', null, 'CARVAO COCO ZOMO 1KG', 'PCT', 20, 18.5, 'prod-7001', 'Carvão de coco Zomo 1 kg'),
    item(6, 'ZOMSLK', null, 'SEDA ZOMO SLIM KS PRETA', 'UN', 50, 2.9, null, null),
    item(7, 'ZOMFT5', null, 'FITA PAPEL ZOMO ROLO 5M', 'UN', 2.5, 8, null, null),
  ],
}

/** XML mínimo de NF-e (o banco é quem lê; nos testes só viaja como texto). */
export const XML_EXEMPLO = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe26111123456789000110550010000012451000012458"><ide><nNF>1245</nNF><serie>1</serie><dhEmi>2026-11-18T10:00:00-03:00</dhEmi></ide><emit><CNPJ>23456789000110</CNPJ><xNome>Distribuidora Sertão Tabacaria Ltda</xNome></emit><det nItem="1"><prod><cProd>ZOM001</cProd><cEAN>7898920550018</cEAN><xProd>SEDA ZOMO KING SIZE BROWN</xProd><uCom>UN</uCom><qCom>120.0000</qCom><vUnCom>2.6000</vUnCom></prod></det><total><ICMSTot><vNF>1473.40</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`
