// D16 · como cada DAV aparece (situação, filtro) e o que o menu ⋯ oferece. As regras de verdade de cada
// ação (cancelar, trocar, devolver, alterar pagamento) são do banco; aqui só se apaga o que não se aplica.
import type { NomeIcone, TomSituacao } from '@/ui'
import type { DadosCupomDav } from '@/lib/dispositivos'
import type { DavEmitido, VendaDetalhe } from './banco'

export type Filtro = 'todos' | 'finalizados' | 'cancelados' | 'importados' | 'devolvidos'

export const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'finalizados', rotulo: 'Finalizados' },
  { id: 'cancelados', rotulo: 'Cancelados' },
  { id: 'importados', rotulo: 'Importados' },
  { id: 'devolvidos', rotulo: 'Devolvidos' },
]

/** Mesmas condições do filtro do banco (vendas_emitidas). */
export function passaNoFiltro(d: Pick<DavEmitido, 'situacao' | 'devolvido'>, f: Filtro): boolean {
  switch (f) {
    case 'finalizados':
      return d.situacao === 'finalizada'
    case 'cancelados':
      return d.situacao === 'cancelada'
    case 'importados':
      return d.situacao === 'importada'
    case 'devolvidos':
      return d.devolvido
    default:
      return true
  }
}

export function situacaoDoDav(d: Pick<DavEmitido, 'situacao' | 'devolvido'>): { texto: string; tom: TomSituacao } {
  if (d.situacao === 'cancelada') return { texto: 'Cancelado', tom: 'erro' }
  if (d.devolvido) return { texto: 'Devolvido', tom: 'aviso' }
  if (d.situacao === 'importada') return { texto: 'Importado', tom: 'info' }
  if (d.situacao === 'finalizada') return { texto: 'Finalizado', tom: 'positivo' }
  return { texto: d.situacao, tom: 'apagado' }
}

/** Formas que a troca de forma pode mexer: tudo o que não é PRAZO nem Crédito do cliente (esses ficam como estão). */
export function pagamentosQueMudam<T extends { tipo: string; ativo: boolean }>(pagamentos: T[]): T[] {
  return pagamentos.filter((p) => p.ativo && p.tipo !== 'prazo' && p.tipo !== 'credito_cliente')
}

/** Venda toda a prazo ou em crédito do cliente: não há forma para trocar (o total a distribuir é zero). */
export function semFormaParaTrocar(venda: { pagamentos: { tipo: string; ativo: boolean }[] }): boolean {
  return pagamentosQueMudam(venda.pagamentos).length === 0
}

export type AcaoDav = 'reimpressao' | 'whatsapp' | 'ticket' | 'importar' | 'alterar_pagamento' | 'cancelar' | 'troca' | 'devolucao'

export interface ItemAcao {
  acao: AcaoDav
  rotulo: string
  icone: NomeIcone
  desativado: boolean
}

/** Telas da Onda 2 que já chegaram (D17, D18, D19): achadas por glob, como o D02 acha o D24. */
export interface TelasDisponiveis {
  cancelar: boolean
  troca: boolean
  devolucao: boolean
}

/**
 * Menu ⋯ do DAV, na ordem da especificação. A regra de verdade de cada ação é do banco; aqui só se apaga o que
 * não se aplica: DAV cancelado não reimprime, não vai por WhatsApp nem gera ticket (o cupom valeria numa troca);
 * importar e alterar forma de pagamento são só do finalizado (importado fica sem os dois); cancelar não vale
 * para venda com devolução; troca e devolução chegam com D18 e D19. Permissão é do banco (venda.importar_nfce,
 * venda.alterar_pagamento com senha do supervisor): a recusa aparece na tela. Alterar forma de pagamento também fica
 * apagado quando o detalhe da venda mostra que ela foi toda a prazo ou em crédito (nada a trocar).
 */
export function acoesDoDav(d: Pick<DavEmitido, 'situacao' | 'devolvido'>, telas: TelasDisponiveis, extra: { semFormaParaTrocar?: boolean } = {}): ItemAcao[] {
  const finalizado = d.situacao === 'finalizada'
  const cancelado = d.situacao === 'cancelada'
  return [
    { acao: 'reimpressao', rotulo: 'Reimpressão do cupom', icone: 'impressora', desativado: cancelado },
    { acao: 'whatsapp', rotulo: 'Enviar por WhatsApp', icone: 'whats', desativado: cancelado },
    { acao: 'ticket', rotulo: 'Imprimir ticket para troca', icone: 'etiqueta', desativado: cancelado },
    { acao: 'importar', rotulo: 'Importar no NFC-e', icone: 'nota', desativado: !finalizado },
    { acao: 'alterar_pagamento', rotulo: 'Alterar forma de pagamento', icone: 'moeda', desativado: !finalizado || !!extra.semFormaParaTrocar },
    { acao: 'cancelar', rotulo: 'Cancelar cupom', icone: 'fechar', desativado: !telas.cancelar || !finalizado || d.devolvido },
    { acao: 'troca', rotulo: 'Troca', icone: 'transferir', desativado: !telas.troca || cancelado },
    { acao: 'devolucao', rotulo: 'Devolução', icone: 'voltar', desativado: !telas.devolucao || cancelado },
  ]
}

/** Dados do cupom DAV (modelo de @/lib/dispositivos) a partir do venda_detalhe: terminal e hora da venda. */
export function cupomDoDetalhe(v: VendaDetalhe): DadosCupomDav {
  const ativos = v.itens.filter((i) => !i.cancelado)
  const cancelados = v.itens.filter((i) => i.cancelado)
  const codigo = (n: number) => String(n).padStart(6, '0')
  const linhasLoja = [
    [v.loja.nome, [v.loja.cidade, v.loja.uf].filter(Boolean).join('-')].filter(Boolean).join(' · '),
    v.loja.cnpj ? `CNPJ ${v.loja.cnpj}` : '',
  ].filter(Boolean)
  return {
    loja: { fantasia: v.loja.nome_fantasia || v.loja.nome, linhas: linhasLoja },
    numero: v.numero ?? 0,
    finalizadaEm: v.finalizada_em ?? v.aberta_em,
    operador: v.caixa_de ?? v.operador ?? '',
    terminal: v.terminal?.numero ?? 0,
    cliente: v.cliente ? { nome: v.cliente.nome, documento: v.cliente.documento } : null,
    itens: ativos.map((i, n) => ({ numero: n + 1, codigo: codigo(i.codigo), descricao: i.descricao, quantidade: i.quantidade, unitario: i.preco_unitario, total: i.total })),
    cancelados: cancelados.map((i) => ({ codigo: codigo(i.codigo), descricao: i.descricao, quantidade: i.quantidade, unitario: i.preco_unitario, total: i.total })),
    subtotal: v.subtotal,
    desconto: v.desconto_itens + v.desconto_valor,
    acrescimo: v.acrescimo_valor,
    total: v.total,
    pagamentos: v.pagamentos.filter((p) => p.ativo).map((p) => ({ nome: p.forma, valor: p.valor })),
    troco: v.troco,
    observacao: v.observacao,
  }
}
