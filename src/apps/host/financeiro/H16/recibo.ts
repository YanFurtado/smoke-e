// Recibo da baixa (cupom 80 mm), montado com o montador de @/lib/dispositivos: o mesmo documento vira a prévia na tela
// (<Bobina>) e a impressão (ESC/POS ou página do navegador). Todos os valores são o retrato do dia gravado pelo banco
// (recibo): a reimpressão mostra os valores do dia em que a baixa foi feita, não os de hoje.
//
// Seções da especificação: para cada parcela paga, a compra (data e DAV), os produtos com quantidade e valor, o total da
// compra, "PAGO AGORA: PARCELA X DE Y" e quanto falta da compra (ou "COMPRA QUITADA"); depois multa e juros, desconto ou
// dispensa, as formas e o saldo devedor total do cliente. "SUBSTITUI O RECIBO Nº X (DESFEITO)" e "SUBSTITUÍDO PELO
// RECIBO Nº Y" nos recibos de uma baixa desfeita.
import { COLUNAS_80MM, criarDocumento, formatar, type Documento } from '@/lib/dispositivos'
import type { Recibo } from '@/lib/rpc'
import { data, numeroRecibo, numeroVenda, tipoVenda } from '../H14/regras'
import { comprasDoRecibo, encargosDoRecibo } from './regras'

const { valor, dataHora } = formatar

/** 1 → "1"; 0,5 → "0,5" (venda por peso). */
const qtd = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace('.', ','))

/** Número do CNPJ para o cupom, ou "CNPJ a informar" (pendência P3 do cliente). */
export function cnpjNoCupom(cnpj: string | null | undefined): string {
  const d = (cnpj ?? '').replace(/\D/g, '')
  if (d.length !== 14) return 'CNPJ a informar'
  return `CNPJ ${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

export interface OpcoesRecibo {
  /** Sigla da loja ("PNZ") para a linha "Loja PNZ · Petrolina-PE". Sem ela sai só a cidade. */
  sigla?: string
  /** Quando a baixa foi desfeita: desfeito_em da linha do recibo em recibos_cliente (1040). Sem ele a linha "Desfeita por" sai sem a hora. */
  desfeitoEm?: string | null
  colunas?: number
}

export function montarRecibo(r: Recibo, opcoes: OpcoesRecibo = {}): Documento {
  const n = numeroRecibo(r.numero)
  const doc = criarDocumento({ colunas: opcoes.colunas ?? COLUNAS_80MM, titulo: `Recibo ${n}` })
  const loja = r.loja
  const cidade = loja ? `${loja.cidade}-${loja.uf}` : ''
  const local = [opcoes.sigla ? `Loja ${opcoes.sigla}` : null, cidade || null].filter(Boolean).join(' · ')

  doc.centro().negrito().linha((loja?.nome_fantasia ?? 'Smoke House').toUpperCase()).negrito(false)
  if (local) doc.linha(local)
  doc.linha(cnpjNoCupom(loja?.cnpj))
  doc.esquerda().separador()

  doc.centro().negrito().linha(`RECIBO Nº ${n}`).negrito(false)
  doc.linha(`${dataHora(r.data)} · baixa por ${r.operador}`)
  if (r.substitui_numero != null) doc.negrito().linha(`SUBSTITUI O RECIBO Nº ${numeroRecibo(r.substitui_numero)} (DESFEITO)`).negrito(false)
  if (r.desfeito) {
    doc.negrito().linha('BAIXA DESFEITA').negrito(false)
    if (r.substituido_por_numero != null) doc.negrito().linha(`SUBSTITUÍDO PELO RECIBO Nº ${numeroRecibo(r.substituido_por_numero)}`).negrito(false)
    const quando = opcoes.desfeitoEm ?? null
    const quem = [r.desfeito_por ? `por ${r.desfeito_por}` : null, quando ? dataHora(quando) : null].filter(Boolean).join(' · ')
    if (quem) doc.linha(`Desfeita ${quem}`)
    if (r.motivo_desfazer) doc.linha(`Motivo: ${r.motivo_desfazer}`)
  }
  doc.esquerda().separador()

  if (r.cliente) doc.linha(`Cliente: ${r.cliente.nome}`).separador()

  for (const c of comprasDoRecibo(r)) {
    doc.linha(`COMPRA ${tipoVenda(c.tipo)} ${numeroVenda(c.numero)} · ${data(c.data)}`)
    for (const p of c.produtos) doc.colunas(`${qtd(p.quantidade)} ${p.descricao.toUpperCase()}`, valor(p.total))
    doc.colunas('Total da compra', valor(c.total))
    for (const p of c.parcelas) {
      doc.negrito().colunas(`PAGO AGORA: PARCELA ${p.parcela} DE ${p.total_parcelas}`, valor(p.principal)).negrito(false)
      if (Number(p.principal_depois) > 0) doc.colunas(`Resta da parcela ${p.parcela}`, valor(p.principal_depois))
    }
    if (c.falta > 0) doc.negrito().colunas('FALTA DESTA COMPRA', valor(c.falta)).negrito(false)
    else doc.centro().negrito().linha('COMPRA QUITADA').negrito(false).esquerda()
    doc.separador()
  }

  const { pagos, dispensados } = encargosDoRecibo(r)
  if (dispensados > 0) doc.colunas('Multa e juros dispensados', valor(dispensados))
  else doc.colunas('Multa e juros', valor(pagos))
  doc.colunas('Desconto', valor(r.desconto ?? 0))
  doc.negrito().colunas('TOTAL PAGO', valor(r.valor_pago)).negrito(false)
  for (const f of r.formas ?? []) doc.colunas(f.forma, valor(f.valor))
  doc.separador()
  doc.negrito().colunas('SALDO DEVEDOR TOTAL', valor(r.saldo_devedor)).negrito(false)
  doc.avancar(3).cortar()
  return doc.documento()
}
