// Ticket para troca futura (D16): sem preços, com o número T + número da venda e a data limite da troca.
// O código de barras traz o mesmo T1479 para o leitor do D18 (Troca, "exigir ticket").
import { COLUNAS_80MM, criarDocumento, formatar, type Documento } from '@/lib/dispositivos'
import type { TicketTroca } from './banco'

const recuo = '  '

/** 'AAAA-MM-DD' → '01/12/2026' (sem passar por Date: o dia vem pronto do servidor, no fuso da loja). */
export function dataDoServidor(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function montarTicketTroca(t: TicketTroca, loja: { fantasia: string; linha?: string }, opcoes: { colunas?: number } = {}): Documento {
  const doc = criarDocumento({ colunas: opcoes.colunas ?? COLUNAS_80MM, titulo: `Ticket ${t.codigo}` })
  doc.centro().negrito().linha(loja.fantasia.toUpperCase()).negrito(false)
  if (loja.linha) doc.linha(loja.linha)
  doc.negrito().linha('TICKET PARA TROCA').negrito(false)
  doc.esquerda().separador()
  doc.colunas('Ticket', t.codigo)
  doc.colunas(`DAV ${formatar.numero(t.numero)}`, dataDoServidor(t.dataVenda))
  doc.negrito().colunas('Troca até', dataDoServidor(t.dataLimite)).negrito(false)
  doc.separador()
  doc.linha('ITENS')
  for (const i of t.itens) doc.linha(`${recuo}${i.quantidade} × ${i.descricao}`)
  doc.separador()
  doc.centro().codigoBarras(t.codigo, { altura: 56 })
  doc.linha('Apresente este ticket na troca')
  doc.avancar(2).cortar()
  return doc.documento()
}
