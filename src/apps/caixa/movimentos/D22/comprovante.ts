// Comprovante de fechamento (cupom 80 mm), montado com o montador de @/lib/dispositivos: o mesmo
// documento vira a prévia na tela (<Bobina>) e a impressão (ESC/POS ou página do navegador).
// Seções da especificação: DAV, NFC-e, Totalizadores, Recebido de clientes, Sangrias e suprimentos,
// Gaveta e, só quando houver, Divergência. Cancelados (DAV e NFC-e) e o PRAZO bruto/abatido saem só quando houver. Todos os valores e horas vêm do servidor (resumo_caixa).
import { COLUNAS_80MM, criarDocumento, formatar, type Documento } from '@/lib/dispositivos'
import type { ResumoCaixa } from './banco'

export interface LojaComprovante {
  /** Nome fantasia (HOST › Empresa). */
  fantasia: string
  /** Linha de baixo (ex.: "Smoke House PNZ · PE"). */
  linha?: string
}

const { valor, dataHora, terminal } = formatar
const recuo = '  '

/** Nome da forma no cupom: PRAZO sai como "PRAZO (líquido)". */
export function nomeDaForma(f: { forma: string; tipo: string }): string {
  return f.tipo === 'prazo' ? 'PRAZO (líquido)' : f.forma
}

export function montarComprovanteFechamento(r: ResumoCaixa, loja: LojaComprovante, opcoes: { colunas?: number } = {}): Documento {
  const doc = criarDocumento({ colunas: opcoes.colunas ?? COLUNAS_80MM, titulo: `Fechamento ${r.caixa_de}` })
  const negativo = (n: number) => valor(n === 0 ? 0 : -Math.abs(n))

  doc.centro().negrito().linha(loja.fantasia.toUpperCase()).negrito(false)
  if (loja.linha) doc.linha(loja.linha)
  doc.linha(r.fechado_em ? 'FECHAMENTO DE CAIXA' : 'FECHAMENTO DE CAIXA (PRÉVIA)')
  doc.esquerda().separador()

  doc.colunas(`Caixa de ${r.caixa_de}`, terminal(r.terminal.numero))
  doc.colunas('Abertura', dataHora(r.aberto_em))
  if (r.fechado_em) doc.colunas(r.fechado_automaticamente ? 'Fechamento (automático)' : 'Fechamento', dataHora(r.fechado_em))
  else doc.colunas('Prévia em', dataHora(r.agora))
  doc.separador()

  doc.linha('DAV')
  doc.colunas(`${recuo}Vendas ${r.qtd_vendas_dav}`, valor(r.vendido_dav))
  // Cancelados: DAVs finalizados e depois cancelados neste caixa (já fora do vendido); só informativo.
  if ((r.davs_cancelados ?? 0) > 0) doc.colunas(`${recuo}Cancelados ${r.davs_cancelados}`, valor(r.davs_cancelados_valor ?? 0))
  if (r.davs_sem_nota > 0) doc.colunas(`${recuo}Sem NFC-e`, String(r.davs_sem_nota))
  doc.linha('NFC-e')
  doc.colunas(`${recuo}Notas ${r.qtd_vendas_nfce}`, valor(r.vendido_nfce))
  if ((r.nfce_canceladas ?? 0) > 0) doc.colunas(`${recuo}Canceladas`, String(r.nfce_canceladas))
  if (r.cancelamentos_dinheiro > 0) doc.colunas('Cancelamentos em dinheiro', negativo(r.cancelamentos_dinheiro))
  doc.separador()

  doc.linha('TOTALIZADORES')
  for (const f of r.por_forma) {
    doc.colunas(`${recuo}${nomeDaForma(f)}`, valor(f.total))
    // PRAZO líquido = vendido − abatido por devolução/troca; mostra a conta quando houve abatimento.
    if (f.tipo === 'prazo' && (r.prazo_abatido ?? 0) > 0) {
      doc.colunas(`${recuo}${recuo}Vendido`, valor(r.prazo_bruto ?? f.total + (r.prazo_abatido ?? 0)))
      doc.colunas(`${recuo}${recuo}Abatido`, negativo(r.prazo_abatido ?? 0))
    }
    if (f.informado != null) doc.colunas(`${recuo}${recuo}Informado`, valor(f.informado))
  }
  if (r.devolucoes > 0) doc.colunas(`${recuo}Devoluções`, negativo(r.devolucoes))
  doc.negrito().colunas('TOTAL RECEBIDO', valor(r.total_recebido)).negrito(false)
  doc.separador()

  doc.linha('RECEBIDO DE CLIENTES')
  doc.colunas(`${recuo}Crédito lançado`, valor(r.recebido_clientes))
  doc.linha('SANGRIAS E SUPRIMENTOS')
  doc.colunas(`${recuo}Suprimento`, valor(r.suprimentos))
  doc.colunas(`${recuo}Sangria`, negativo(r.sangrias))
  doc.linha('GAVETA')
  doc.colunas(`${recuo}Fundo de troco`, valor(r.fundo_troco))
  if (r.devolucoes_dinheiro > 0) doc.colunas(`${recuo}Devoluções em dinheiro`, negativo(r.devolucoes_dinheiro))
  doc.negrito().colunas(`${recuo}Dinheiro na gaveta`, valor(r.dinheiro_gaveta)).negrito(false)

  if (r.divergencias.length > 0) {
    doc.separador().linha('DIVERGÊNCIA')
    for (const d of r.divergencias) {
      doc.colunas(`${recuo}${d.forma} no sistema`, valor(d.valor_sistema))
      doc.colunas(`${recuo}${d.forma} contado`, valor(d.valor_contado))
      doc.colunas(`${recuo}Diferença`, valor(d.diferenca))
      doc.linha(`${recuo}Motivo: ${d.motivo}`)
      if (d.observacao) doc.linha(`${recuo}${d.observacao}`)
      doc.linha(`${recuo}${d.usuario} · ${dataHora(d.criado_em)}`)
    }
  }

  doc.separador().avancar(2).cortar()
  return doc.documento()
}
