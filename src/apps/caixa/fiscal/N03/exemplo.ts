// NFC-e fictícia da N03 (testes, capturas): a mesma venda da N02 e do FigCraft (5 linhas, 7 peças, Pix + Dinheiro, desconto de R$ 5,00,
// troco de R$ 10,00, CPF na nota). O XML é o que o serviço fiscal escreve (procNFe, ou NFe assinado na contingência), sem assinatura.
import type { NotaEmitida } from '../_comum/emissao'
import { CHAVE, NFCE_ID, NOTA_AUTORIZADA, NOTA_CONTINGENCIA } from '../N02/exemplo'

export { CHAVE, NFCE_ID }

export interface OpcoesXml {
  /** 1 produção, 2 homologação. */
  ambiente?: 1 | 2
  /** tpEmis 9: sem protNFe, com dhCont. */
  contingencia?: boolean
  semConsumidor?: boolean
  semQr?: boolean
  semTributos?: boolean
  /** Troca o nome do consumidor. */
  consumidor?: string
}

const ITENS = [
  { cod: '006264', nome: 'Seda Zomo King Size Brown', qtd: '2.0000', un: '5.0000000000', total: '10.00' },
  { cod: '004120', nome: 'Papelito Marrom c/ Piteira + Bandeja', qtd: '1.0000', un: '15.0000000000', total: '15.00' },
  { cod: '002210', nome: 'Isqueiro Clipper Largo Estampado', qtd: '1.0000', un: '14.0000000000', total: '14.00' },
  { cod: '005514', nome: 'Essência Zomo Love 66 50 g', qtd: '2.0000', un: '18.0000000000', total: '36.00' },
  { cod: '007702', nome: 'Piteira de vidro Squadafum 6 mm', qtd: '1.0000', un: '25.0000000000', total: '25.00' },
]

export const URL_CHAVE = 'https://nfce.sefaz.pe.gov.br/nfce/consulta'
export const QR_CODE = `https://nfce.sefaz.pe.gov.br/nfce-web/consultarNFCe?p=${CHAVE}|2|1|1|A1B2C3D4E5F60718293A4B5C6D7E8F9012345678`

export function xmlNfce(o: OpcoesXml = {}): string {
  const ambiente = o.ambiente ?? 1
  const itens = ITENS.map(
    (it, i) =>
      `<det nItem="${i + 1}"><prod><cProd>${it.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${ambiente === 2 && i === 0 ? 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : it.nome}</xProd><NCM>24022000</NCM><CFOP>5405</CFOP><uCom>UN</uCom><qCom>${it.qtd}</qCom><vUnCom>${it.un}</vUnCom><vProd>${it.total}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>${it.qtd}</qTrib><vUnTrib>${it.un}</vUnTrib><indTot>1</indTot></prod><imposto><vTotTrib>1.00</vTotTrib></imposto></det>`,
  ).join('')
  const dest = o.semConsumidor
    ? ''
    : `<dest><CPF>12345678909</CPF><xNome>${ambiente === 2 ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : (o.consumidor ?? 'Mariana Albuquerque')}</xNome><indIEDest>9</indIEDest></dest>`
  const infCpl = ['Venda 1207 - Terminal 01', o.semTributos ? null : 'Trib aprox R$ 12,73 Federal, R$ 17,10 Estadual e R$ 0,00 Municipal. Fonte: IBPT 26.2.A'].filter(Boolean).join(' | ')
  const nfe =
    `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${CHAVE}" versao="4.00">` +
    `<ide><cUF>26</cUF><cNF>38193337</cNF><natOp>VENDA AO CONSUMIDOR</natOp><mod>65</mod><serie>1</serie><nNF>4823</nNF><dhEmi>2026-11-24T17:42:51-03:00</dhEmi><tpNF>1</tpNF><idDest>1</idDest><cMunFG>2611101</cMunFG><tpImp>4</tpImp><tpEmis>${o.contingencia ? 9 : 1}</tpEmis><cDV>2</cDV><tpAmb>${ambiente}</tpAmb><finNFe>1</finNFe><indFinal>1</indFinal><indPres>1</indPres>${o.contingencia ? '<dhCont>2026-11-24T17:42:51-03:00</dhCont><xJust>SEFAZ-PE sem resposta</xJust>' : ''}</ide>` +
    `<emit><CNPJ>12345678000195</CNPJ><xNome>SMOKE HOUSE TABACARIA LTDA</xNome><xFant>Smoke House Tabacaria</xFant><enderEmit><xLgr>R. Joaquim Nabuco</xLgr><nro>78</nro><xBairro>Centro</xBairro><cMun>2611101</cMun><xMun>Petrolina</xMun><UF>PE</UF><CEP>56302000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderEmit><IE>0123456789</IE><CRT>1</CRT></emit>` +
    dest +
    itens +
    `<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vProd>100.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>5.00</vDesc><vOutro>0.00</vOutro><vNF>95.00</vNF>${o.semTributos ? '' : '<vTotTrib>29.83</vTotTrib>'}</ICMSTot></total>` +
    `<transp><modFrete>9</modFrete></transp>` +
    `<pag><detPag><indPag>0</indPag><tPag>17</tPag><vPag>45.00</vPag></detPag><detPag><tPag>01</tPag><vPag>60.00</vPag></detPag><vTroco>10.00</vTroco></pag>` +
    `<infAdic><infCpl>${infCpl}</infCpl></infAdic></infNFe>` +
    (o.semQr ? '' : `<infNFeSupl><qrCode><![CDATA[${QR_CODE}]]></qrCode><urlChave>${URL_CHAVE}</urlChave></infNFeSupl>`) +
    `</NFe>`
  if (o.contingencia) return `<?xml version="1.0" encoding="UTF-8"?>${nfe}`
  const prot = `<protNFe versao="4.00"><infProt><tpAmb>${ambiente}</tpAmb><verAplic>PE-v2.0</verAplic><chNFe>${CHAVE}</chNFe><dhRecbto>2026-11-24T17:42:53-03:00</dhRecbto><nProt>126260019482317</nProt><digVal>abc=</digVal><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>`
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">${nfe}${prot}</nfeProc>`
}

/** Notas do banco que acompanham o XML (o ambiente e a emissão da nota vêm do banco; o papel, do XML). */
export const NOTA_PRODUCAO: NotaEmitida = { ...NOTA_AUTORIZADA, ambiente: 1 }
export const NOTA_HOMOLOGACAO: NotaEmitida = { ...NOTA_AUTORIZADA, ambiente: 2 }
export const NOTA_EM_CONTINGENCIA: NotaEmitida = { ...NOTA_CONTINGENCIA, ambiente: 1, xmlPath: NOTA_AUTORIZADA.xmlPath }
