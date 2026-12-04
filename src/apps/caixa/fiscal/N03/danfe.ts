// N03 · o DANFE NFC-e de 80 mm como Documento da bobina (o mesmo montador do cupom DAV, @/lib/dispositivos). A tela mostra este Documento na
// <Bobina> (paraLinhasBobina) e a impressora recebe ESTE MESMO Documento (imprimir): o que se vê é o que sai.
//
// Tudo sai do XML da nota (xml.ts). Regras de papel que isto carrega:
//  - homologação (tpAmb 2): "EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO / SEM VALOR FISCAL" no alto e na área de mensagem fiscal;
//  - contingência offline (tpEmis 9) ainda sem protocolo: "EMITIDA EM CONTINGÊNCIA / Pendente de autorização" e duas vias (consumidor e
//    estabelecimento). Duas vias é a regra do MOC para a contingência off-line; a confirmação para a UF (PE) é do contador;
//  - Lei 12.741: o total vem de vTotTrib e o detalhe (federal, estadual, municipal, fonte IBPT) do infCpl que o serviço fiscal escreve;
//  - o QR Code já vem pronto do XML (infNFeSupl/qrCode): nada de CSC aqui.
import { COLUNAS_80MM, criarDocumento, formatar, juntarDocumentos, type Documento } from '@/lib/dispositivos'
import { chaveEmBlocos, documentoFormatado, rotuloDocumento } from '../_comum/formato'
import { ErroXml, type NfceDoXml } from './xml'

export type ViaDoDanfe = 'consumidor' | 'estabelecimento'

/** Em que a nota foi emitida, como o papel diz. */
export const MARCA_HOMOLOGACAO = ['EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO', 'SEM VALOR FISCAL']
export const MARCA_CONTINGENCIA = ['EMITIDA EM CONTINGÊNCIA', 'Pendente de autorização']
/** Reimpressão de nota cancelada: sem a marca o papel passaria por nota válida. */
export const MARCA_CANCELADA = ['NFC-e CANCELADA', 'SEM VALOR FISCAL']

/** Saiu em contingência e a SEFAZ ainda não autorizou. Depois de transmitida e autorizada, o XML tem o protocolo e o papel o mostra. */
export const pendenteDeAutorizacao = (n: Pick<NfceDoXml, 'tpEmis' | 'protocolo'>) => n.tpEmis === 9 && !n.protocolo

const FORMAS: Record<string, string> = {
  '01': 'Dinheiro',
  '02': 'Cheque',
  '03': 'Cartão de crédito',
  '04': 'Cartão de débito',
  '05': 'Crédito loja',
  '10': 'Vale alimentação',
  '11': 'Vale refeição',
  '12': 'Vale presente',
  '13': 'Vale combustível',
  '15': 'Boleto bancário',
  '16': 'Depósito bancário',
  '17': 'Pix',
  '18': 'Transferência',
  '19': 'Programa de fidelidade',
  '90': 'Sem pagamento',
  '99': 'Outros',
}

export function nomeDaForma(tipo: string, descricao: string | null): string {
  if (tipo === '99' && descricao) return descricao
  return FORMAS[tipo] ?? `Pagamento ${tipo}`
}

/**
 * Decimal em texto → pt-BR, sem passar por número: "12.5" → "12,50", "5.0000000000" → "5,00", "1234.5" → "1.234,50".
 * Mostra no mínimo `min` e no máximo `max` casas (arredonda para cima a partir de 5, sobre os dígitos).
 */
export function decimalBr(valor: string, min = 2, max = 2): string {
  const negativo = valor.trim().startsWith('-')
  const [i = '0', d = ''] = valor.trim().replace(/^[-+]/, '').split('.')
  let digitos = BigInt((i || '0') + d.padEnd(max, '0').slice(0, max))
  if (d.length > max && d[max] >= '5') digitos += 1n
  const todos = digitos.toString().padStart(max + 1, '0')
  const inteiro = max > 0 ? todos.slice(0, -max) : todos
  let dec = max > 0 ? todos.slice(-max) : ''
  while (dec.length > min && dec.endsWith('0')) dec = dec.slice(0, -1)
  const agrupado = inteiro.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const zero = !/[1-9]/.test(inteiro + dec)
  return (negativo && !zero ? '-' : '') + agrupado + (dec ? ',' + dec : '')
}

export const moedaBr = (v: string) => decimalBr(v, 2, 2)
const quantidadeBr = (v: string) => decimalBr(v, 0, 4)
const unitarioBr = (v: string) => decimalBr(v, 2, 4)

const temValor = (v: string) => /[1-9]/.test(v)

/** "Trib aprox R$ 12,73 Federal, R$ 17,10 Estadual e R$ 0,00 Municipal. Fonte: IBPT 26.2.A" (texto da Lei12741 do serviço fiscal). */
const TRIBUTOS = /Trib aprox R\$\s*([\d.,]+) Federal, R\$\s*([\d.,]+) Estadual e R\$\s*([\d.,]+) Municipal\.?(?:\s*Fonte:\s*([^|]*))?/i

export interface InformacoesDaNota {
  /** O que o contribuinte escreveu (ex.: "Venda 123 - Terminal 01"). */
  complementares: string[]
  tributos: { federal: string; estadual: string; municipal: string; fonte: string | null } | null
}

export function separarInformacoes(infCpl: string | null): InformacoesDaNota {
  const partes = (infCpl ?? '').split(' | ').map((p) => p.trim()).filter(Boolean)
  const complementares: string[] = []
  let tributos: InformacoesDaNota['tributos'] = null
  for (const p of partes) {
    const m = TRIBUTOS.exec(p)
    if (m) tributos = { federal: m[1], estadual: m[2], municipal: m[3], fonte: m[4]?.trim() || null }
    else complementares.push(p)
  }
  return { complementares, tributos }
}

/** As vias que saem na impressora: uma, ou duas na contingência offline ainda pendente. */
export function viasDoDanfe(n: Pick<NfceDoXml, 'tpEmis' | 'protocolo'>): ViaDoDanfe[] {
  return pendenteDeAutorizacao(n) ? ['consumidor', 'estabelecimento'] : ['consumidor']
}

export const rotuloDaVia = (via: ViaDoDanfe) => (via === 'consumidor' ? 'Via consumidor' : 'Via estabelecimento')

const textoHomologacao = /HOMOLOGACAO|HOMOLOGAÇÃO/i

/** Chave em duas linhas de blocos de 4 (6 + 5 blocos): cabe nas 42 e nas 48 colunas. */
export function linhasDaChave(chave: string): [string, string] {
  const blocos = chaveEmBlocos(chave).split(' ')
  return [blocos.slice(0, 6).join(' '), blocos.slice(6).join(' ')]
}

export interface OpcoesDanfe {
  via?: ViaDoDanfe
  colunas?: number
  /** O banco diz que a nota está cancelada (o XML autorizado não diz). */
  cancelada?: boolean
}

/** Uma via do DANFE NFC-e. */
export function montarDanfe(n: NfceDoXml, opcoes: OpcoesDanfe = {}): Documento {
  if (!n.qrCode) throw new ErroXml('A nota não tem QR Code: sem ele o DANFE não pode ser impresso')
  const via = opcoes.via ?? 'consumidor'
  const colunas = opcoes.colunas ?? COLUNAS_80MM
  const homologacao = n.ambiente === 2
  const contingencia = pendenteDeAutorizacao(n)
  const cancelada = opcoes.cancelada === true
  const recuo = '    '
  const doc = criarDocumento({ colunas, titulo: `DANFE NFC-e ${formatar.numero(n.numero, 9)}` })

  const marca = (linhas: string[]) => {
    doc.centro().negrito()
    for (const l of linhas) doc.linha(l)
    doc.negrito(false)
  }

  // emitente ----------------------------------------------------------------------------------
  const e = n.emitente
  const end = e.endereco
  doc.centro().negrito().linha((e.fantasia ?? e.razao).toUpperCase()).negrito(false)
  doc.linha([`CNPJ ${documentoFormatado(e.cnpj)}`, e.ie ? `IE ${e.ie}` : null].filter(Boolean).join(' · '))
  doc.linha([end.logradouro, [end.numero, end.complemento].filter(Boolean).join(' '), end.bairro].filter(Boolean).join(', '))
  doc.linha(`${end.municipio}-${end.uf}${end.cep ? ` · CEP ${end.cep}` : ''}${end.fone ? ` · ${end.fone}` : ''}`)
  doc.esquerda().separador()

  doc.centro().linha('Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica')
  doc.linha('Não permite aproveitamento de crédito de ICMS')
  if (homologacao) marca(MARCA_HOMOLOGACAO)
  if (cancelada) marca(MARCA_CANCELADA)
  if (contingencia) marca(MARCA_CONTINGENCIA)
  else if (n.tpEmis === 9) marca(MARCA_CONTINGENCIA.slice(0, 1))
  doc.esquerda().separador()

  // itens -------------------------------------------------------------------------------------
  doc.linha('Item Descrição')
  doc.colunas(`${recuo}Código Qtde UN x Vl.unit`, 'Vl.total')
  for (const it of n.itens) {
    doc.linha(`${formatar.numero(it.numero, 3)} ${it.descricao}`)
    doc.colunas(`${recuo}${it.codigo} ${quantidadeBr(it.quantidade)} ${it.unidade} x ${unitarioBr(it.unitario)}`, moedaBr(it.total))
  }
  doc.separador()

  // totais e pagamento ------------------------------------------------------------------------
  const qtde = n.itens.reduce((s, i) => s + Number(i.quantidade), 0)
  doc.colunas('Qtde total de itens', quantidadeBr(String(qtde)))
  doc.colunas('Valor total R$', moedaBr(n.totais.produtos))
  if (temValor(n.totais.desconto)) doc.colunas('Desconto R$', moedaBr(n.totais.desconto))
  if (temValor(n.totais.outros)) doc.colunas('Acréscimos R$', moedaBr(n.totais.outros))
  doc.negrito().colunas('Valor a pagar R$', moedaBr(n.totais.nota)).negrito(false)
  doc.colunas('Forma de pagamento', 'Valor pago R$')
  for (const p of n.pagamentos) doc.colunas(nomeDaForma(p.tipo, p.descricao), moedaBr(p.valor))
  if (temValor(n.troco)) doc.colunas('Troco R$', moedaBr(n.troco))
  doc.separador()

  // Lei 12.741 e informações complementares ---------------------------------------------------
  const info = separarInformacoes(n.informacoes)
  if (n.totais.tributos !== null || info.tributos) {
    doc.colunas('Tributos aproximados (Lei 12.741)', n.totais.tributos !== null ? `R$ ${moedaBr(n.totais.tributos)}` : '')
    if (info.tributos) {
      const t = info.tributos
      doc.linha(`Federal R$ ${t.federal} · Estadual R$ ${t.estadual}`)
      doc.linha(`Municipal R$ ${t.municipal}${t.fonte ? ` · Fonte: ${t.fonte}` : ''}`)
    }
  }
  for (const c of info.complementares) doc.linha(c)
  if (homologacao) {
    doc.centro().negrito().linha(MARCA_HOMOLOGACAO.join(' - ')).negrito(false).esquerda()
  }
  if (cancelada) {
    doc.centro().negrito().linha(MARCA_CANCELADA.join(' - ')).negrito(false).esquerda()
  }
  if (contingencia) {
    doc.centro().negrito().linha(MARCA_CONTINGENCIA.join(' - ')).negrito(false).esquerda()
  }
  doc.separador()

  // chave de acesso ---------------------------------------------------------------------------
  const [chave1, chave2] = linhasDaChave(n.chave)
  doc.centro().linha('Consulte pela chave de acesso em')
  if (n.urlChave) doc.linha(n.urlChave.replace(/^https?:\/\//i, ''))
  doc.linha(chave1)
  if (chave2) doc.linha(chave2)
  doc.esquerda().separador()

  // consumidor --------------------------------------------------------------------------------
  doc.centro()
  if (n.consumidor) {
    const d = n.consumidor.documento.replace(/\D/g, '')
    const rotulo = d.length === 0 ? 'Documento' : rotuloDocumento(d)
    doc.linha(`Consumidor ${rotulo} ${documentoFormatado(d) ?? n.consumidor.documento}`)
    // em homologação o XML leva a frase fixa da SEFAZ no lugar do nome: o papel já traz a marca
    if (n.consumidor.nome && !textoHomologacao.test(n.consumidor.nome)) doc.linha(n.consumidor.nome)
  } else {
    doc.linha('CONSUMIDOR NÃO IDENTIFICADO')
  }
  doc.esquerda().separador()

  // identificação, QR Code e protocolo --------------------------------------------------------
  doc.centro().negrito().linha(`NFC-e nº ${formatar.numero(n.numero, 9)}  Série ${formatar.numero(n.serie, 3)}`).negrito(false)
  doc.linha(`Emissão ${formatar.dataHora(n.emissao, { segundos: true })}`)
  doc.linha(rotuloDaVia(via))
  doc.avancar(1)
  doc.qrcode(n.qrCode, { modulo: 5, correcao: 'M' })
  doc.avancar(1)
  if (contingencia) {
    if (n.dhCont) doc.linha(`Contingência desde ${formatar.dataHora(n.dhCont, { segundos: true })}`)
    doc.linha('Aguardando autorização da SEFAZ')
  } else if (n.protocolo) {
    doc.linha(`Protocolo de autorização ${n.protocolo}`)
    if (n.dhRecbto) doc.linha(`Data de autorização ${formatar.dataHora(n.dhRecbto, { segundos: true })}`)
  }
  doc.avancar(3).cortar()
  return doc.documento()
}

/** O que vai para o papel: uma via, ou as duas juntas (contingência offline), num trabalho só. */
export function documentoDanfe(n: NfceDoXml, opcoes: { colunas?: number; cancelada?: boolean } = {}): Documento {
  const docs = viasDoDanfe(n).map((via) => montarDanfe(n, { ...opcoes, via }))
  return docs.length === 1 ? docs[0] : juntarDocumentos(docs, docs[0].titulo)
}
