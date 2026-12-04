// N03 · leitura do XML da NFC-e para o DANFE. O DANFE é o retrato do XML: emitente, itens, totais, pagamentos, consumidor, chave, QR Code e
// protocolo saem DELE, não de uma segunda leitura do banco, para o papel nunca divergir da nota que a SEFAZ recebeu.
//
// O XML guardado no bucket `fiscal` é o procNFe (autorizada), ou o NFe assinado (contingência, sem protNFe). O QR Code já vem pronto em
// infNFeSupl/qrCode (o hash do CSC foi calculado no servidor): o navegador do caixa nunca vê o CSC nem o certificado.
//
// Só texto: valores em dinheiro ficam como o XML os escreve ("12.50") e são formatados por string, sem número de ponto flutuante no meio.

export class ErroXml extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ErroXml'
  }
}

export interface ItemDoXml {
  numero: number
  codigo: string
  descricao: string
  /** qCom como o XML escreve ("2.0000"). */
  quantidade: string
  unidade: string
  /** vUnCom ("5.0000000000"). */
  unitario: string
  /** vProd ("10.00"). */
  total: string
  desconto: string | null
}

export interface PagamentoDoXml {
  /** tPag ("01", "17"…). */
  tipo: string
  /** xPag (só vem em "99 Outros"). */
  descricao: string | null
  valor: string
}

export interface NfceDoXml {
  chave: string
  ambiente: 1 | 2
  /** 1 normal, 9 contingência offline. */
  tpEmis: number
  serie: number
  numero: number
  /** dhEmi, ISO com fuso. */
  emissao: string
  dhCont: string | null
  xJust: string | null
  emitente: {
    razao: string
    fantasia: string | null
    cnpj: string
    ie: string | null
    endereco: { logradouro: string; numero: string; complemento: string | null; bairro: string; municipio: string; uf: string; cep: string | null; fone: string | null }
  }
  consumidor: { documento: string; nome: string | null } | null
  itens: ItemDoXml[]
  totais: { produtos: string; desconto: string; outros: string; nota: string; tributos: string | null }
  pagamentos: PagamentoDoXml[]
  troco: string
  /** infCpl inteiro. */
  informacoes: string | null
  qrCode: string | null
  urlChave: string | null
  /** protNFe: só na nota autorizada. */
  protocolo: string | null
  dhRecbto: string | null
}

function filhos(pai: Element | null | undefined, nome: string): Element[] {
  if (!pai) return []
  return Array.from(pai.children).filter((c) => c.localName === nome)
}

function filho(pai: Element | null | undefined, ...caminho: string[]): Element | null {
  let atual: Element | null | undefined = pai
  for (const nome of caminho) {
    atual = filhos(atual, nome)[0]
    if (!atual) return null
  }
  return atual ?? null
}

function texto(pai: Element | null | undefined, ...caminho: string[]): string | null {
  const t = filho(pai, ...caminho)?.textContent?.trim()
  return t ? t : null
}

function obrigatorio(pai: Element | null | undefined, ...caminho: string[]): string {
  const t = texto(pai, ...caminho)
  if (t === null) throw new ErroXml(`XML sem ${caminho.join('/')}`)
  return t
}

/** Lê o XML da NFC-e (procNFe ou NFe). Lança ErroXml se não for uma NFC-e legível. */
export function lerNfce(xml: string): NfceDoXml {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new ErroXml('O XML da nota não pôde ser lido')
  const infNFe = doc.getElementsByTagName('infNFe')[0]
  if (!infNFe) throw new ErroXml('O arquivo não é uma NFC-e')

  const ide = filho(infNFe, 'ide')
  if (obrigatorio(ide, 'mod') !== '65') throw new ErroXml('O arquivo não é uma NFC-e (modelo 65)')

  const infProt = doc.getElementsByTagName('infProt')[0] ?? null
  const chave = (infNFe.getAttribute('Id') ?? '').replace(/^NFe/, '') || texto(infProt, 'chNFe') || ''
  if (!/^\d{44}$/.test(chave)) throw new ErroXml('XML sem a chave de acesso')

  const emit = filho(infNFe, 'emit')
  const ender = filho(emit, 'enderEmit')
  const dest = filho(infNFe, 'dest')
  const documento = texto(dest, 'CPF') ?? texto(dest, 'CNPJ') ?? texto(dest, 'idEstrangeiro')

  const itens: ItemDoXml[] = filhos(infNFe, 'det').map((det, i) => {
    const prod = filho(det, 'prod')
    return {
      numero: Number(det.getAttribute('nItem')) || i + 1,
      codigo: obrigatorio(prod, 'cProd'),
      descricao: obrigatorio(prod, 'xProd'),
      quantidade: obrigatorio(prod, 'qCom'),
      unidade: texto(prod, 'uCom') ?? 'UN',
      unitario: obrigatorio(prod, 'vUnCom'),
      total: obrigatorio(prod, 'vProd'),
      desconto: texto(prod, 'vDesc'),
    }
  })
  if (itens.length === 0) throw new ErroXml('XML sem itens')

  const tot = filho(infNFe, 'total', 'ICMSTot')
  const pag = filho(infNFe, 'pag')
  const supl = doc.getElementsByTagName('infNFeSupl')[0] ?? null
  const ambiente = Number(obrigatorio(ide, 'tpAmb'))
  if (ambiente !== 1 && ambiente !== 2) throw new ErroXml('XML com ambiente desconhecido')

  return {
    chave,
    ambiente,
    tpEmis: Number(texto(ide, 'tpEmis') ?? 1),
    serie: Number(obrigatorio(ide, 'serie')),
    numero: Number(obrigatorio(ide, 'nNF')),
    emissao: obrigatorio(ide, 'dhEmi'),
    dhCont: texto(ide, 'dhCont'),
    xJust: texto(ide, 'xJust'),
    emitente: {
      razao: obrigatorio(emit, 'xNome'),
      fantasia: texto(emit, 'xFant'),
      cnpj: obrigatorio(emit, 'CNPJ'),
      ie: texto(emit, 'IE'),
      endereco: {
        logradouro: texto(ender, 'xLgr') ?? '',
        numero: texto(ender, 'nro') ?? 's/n',
        complemento: texto(ender, 'xCpl'),
        bairro: texto(ender, 'xBairro') ?? '',
        municipio: texto(ender, 'xMun') ?? '',
        uf: texto(ender, 'UF') ?? '',
        cep: texto(ender, 'CEP'),
        fone: texto(ender, 'fone'),
      },
    },
    consumidor: documento ? { documento, nome: texto(dest, 'xNome') } : null,
    itens,
    totais: {
      produtos: obrigatorio(tot, 'vProd'),
      desconto: texto(tot, 'vDesc') ?? '0.00',
      outros: texto(tot, 'vOutro') ?? '0.00',
      nota: obrigatorio(tot, 'vNF'),
      tributos: texto(tot, 'vTotTrib'),
    },
    pagamentos: filhos(pag, 'detPag').map((d) => ({ tipo: obrigatorio(d, 'tPag'), descricao: texto(d, 'xPag'), valor: obrigatorio(d, 'vPag') })),
    troco: texto(pag, 'vTroco') ?? '0.00',
    informacoes: texto(infNFe, 'infAdic', 'infCpl'),
    qrCode: texto(supl, 'qrCode'),
    urlChave: texto(supl, 'urlChave'),
    protocolo: texto(infProt, 'nProt'),
    dhRecbto: texto(infProt, 'dhRecbto'),
  }
}
