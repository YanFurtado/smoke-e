// Modelo de referência do cupom DAV (D10), igual à bobina do FigCraft.
//
// O terminal impresso é o DA VENDA (venda.terminal), não o do aparelho que
// reimprime: "o DAV impresso sai com o terminal certo de cada venda".
// A data é a da finalização gravada pelo servidor.

import { COLUNAS_80MM, criarDocumento, type Documento } from '../documento/documento'
import { dataHora, dinheiro, numero, terminal, valor } from './formatar'

export interface ItemCupom {
  /** Ordem no cupom (001, 002…), já renumerada depois de cancelamentos. */
  numero: number
  /** Número de cadastro ("006264"). O código de barras não sai no cupom. */
  codigo: string
  descricao: string
  quantidade: number
  unitario: number | string
  total: number | string
}

export interface DadosCupomDav {
  loja: {
    /** Nome fantasia (HOST › Empresa). */
    fantasia: string
    /** Linhas de baixo do cabeçalho (ex.: "Loja PNZ · Petrolina-PE", "CNPJ ..."). */
    linhas: string[]
  }
  numero: number | string
  /** Hora de finalização gravada pelo servidor (ISO). */
  finalizadaEm: string
  operador: string
  /** Número do terminal em que a venda foi feita. */
  terminal: number | string
  cliente?: { nome: string; documento?: string | null } | null
  itens: ItemCupom[]
  cancelados?: Omit<ItemCupom, 'numero'>[]
  subtotal: number | string
  desconto?: number | string | null
  acrescimo?: number | string | null
  total: number | string
  pagamentos: Array<{ nome: string; valor: number | string }>
  troco?: number | string | null
  observacao?: string | null
}

export function montarCupomDav(d: DadosCupomDav, opcoes: { colunas?: number } = {}): Documento {
  const colunas = opcoes.colunas ?? COLUNAS_80MM
  const doc = criarDocumento({ colunas, titulo: `DAV ${numero(d.numero)}` })
  const recuo = '    '

  doc.centro().negrito().linha(d.loja.fantasia.toUpperCase()).negrito(false)
  for (const l of d.loja.linhas) doc.linha(l)
  doc.esquerda().separador()

  doc.colunas(`DAV ${numero(d.numero)}`, dataHora(d.finalizadaEm))
  doc.colunas(`Caixa de ${d.operador}`, terminal(d.terminal))
  if (d.cliente) doc.colunas(`Cliente ${d.cliente.nome}`, d.cliente.documento ?? '')
  doc.separador()

  doc.linha('ITEM DESCRIÇÃO')
  doc.colunas(`${recuo}CÓD.    QTDE × UNIT.`, 'TOTAL')
  for (const it of d.itens) {
    doc.linha(`${numero(it.numero, 3)} ${it.descricao}`)
    doc.colunas(`${recuo}${it.codigo}  ${it.quantidade} × ${valor(it.unitario)}`, valor(it.total))
  }

  if (d.cancelados?.length) {
    doc.separador().linha('CANCELAMENTOS')
    for (const it of d.cancelados) {
      doc.linha(`${recuo}${it.descricao}`)
      doc.colunas(`${recuo}${it.codigo}  ${it.quantidade} × ${valor(it.unitario)}`, valor(-Number(it.total)))
    }
  }

  doc.separador()
  doc.colunas('Qtde de itens', String(d.itens.reduce((s, i) => s + i.quantidade, 0)))
  doc.colunas('Subtotal', valor(d.subtotal))
  if (d.desconto && Number(d.desconto) !== 0) doc.colunas('Desconto', valor(-Math.abs(Number(d.desconto))))
  if (d.acrescimo && Number(d.acrescimo) !== 0) doc.colunas('Acréscimo', valor(d.acrescimo))
  doc.negrito().colunas('TOTAL', dinheiro(d.total)).negrito(false)

  doc.separador()
  for (const p of d.pagamentos) doc.colunas(p.nome, valor(p.valor))
  if (d.troco && Number(d.troco) > 0) doc.colunas('Troco', valor(d.troco))

  doc.separador()
  if (d.observacao?.trim()) doc.linha(`Obs.: ${d.observacao.trim()}`)
  doc.centro().negrito().linha('PARABÉNS POR SUA COMPRA!').normal()
  doc.avancar(2).cortar()
  return doc.documento()
}
