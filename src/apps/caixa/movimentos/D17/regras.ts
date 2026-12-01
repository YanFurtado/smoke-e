// D17 · motivos e a lista "O que acontece", a partir da prévia do banco (previa_cancelamento). Nada é calculado
// aqui: dinheiro, crédito, estornos e bloqueios vêm prontos do servidor.
import type { NomeIcone } from '@/ui'
import type { PreviaCancelamento } from './banco'

export const MOTIVOS = [
  { id: 'cliente_desistiu', rotulo: 'Cliente desistiu' },
  { id: 'erro_lancamento', rotulo: 'Erro de lançamento' },
  { id: 'produto_defeito', rotulo: 'Produto com defeito' },
  { id: 'outro', rotulo: 'Outro' },
] as const

export type Motivo = (typeof MOTIVOS)[number]['id']

export const rotuloDoMotivo = (id: Motivo) => MOTIVOS.find((m) => m.id === id)?.rotulo ?? id

export interface Efeito {
  chave: string
  icone: NomeIcone
  texto: string
  /** Valor em reais, quando o efeito tem. */
  valor?: number
  /** Detalhe da linha de cima (recuado, sem ícone): não soma de novo. */
  sub?: boolean
}

/** Estorno na maquininha (crédito, débito), no Pix ou na forma em que foi pago. */
export function rotuloDoEstorno(e: { forma: string; tipo: string }): string {
  if (e.tipo === 'pix') return 'Estornar no Pix'
  if (e.tipo === 'credito' || e.tipo === 'debito') return `Estornar na maquininha · ${e.forma}`
  return `Estornar em ${e.forma}`
}

export function efeitosDoCancelamento(p: PreviaCancelamento): Efeito[] {
  const unidades = p.produtos.reduce((s, x) => s + Number(x.quantidade), 0)
  const efeitos: Efeito[] = []
  if (unidades > 0) {
    efeitos.push({ chave: 'estoque', icone: 'caixa', texto: `${unidades} ${unidades === 1 ? 'unidade volta' : 'unidades voltam'} para a frente de loja` })
  }
  if (p.sai_do_historico) efeitos.push({ chave: 'historico', icone: 'pessoa', texto: 'A compra sai do histórico do cliente' })
  if (p.dinheiro_devolver > 0) efeitos.push({ chave: 'dinheiro', icone: 'moeda', texto: 'Devolver em dinheiro', valor: p.dinheiro_devolver })
  if (p.credito_volta > 0) efeitos.push({ chave: 'credito', icone: 'pessoa', texto: 'Crédito do cliente que volta', valor: p.credito_volta })
  // credito_volta já inclui o crédito de troca usado na venda; o banco devolve essa parte como crédito do cliente (a troca já está usada).
  if (p.credito_troca_volta > 0) {
    const texto = p.credito_troca_modo === 'credito_do_cliente' ? 'Do crédito de troca usado (volta como crédito do cliente)' : 'Do crédito de troca usado'
    efeitos.push({ chave: 'credito-troca', icone: 'transferir', texto, valor: p.credito_troca_volta, sub: true })
  }
  p.estornos.forEach((e, i) => efeitos.push({ chave: `estorno-${i}`, icone: 'transferir', texto: rotuloDoEstorno(e), valor: e.valor }))
  if (p.prazo_cancelado > 0) efeitos.push({ chave: 'prazo', icone: 'doc', texto: 'O que falta pagar a prazo é cancelado', valor: p.prazo_cancelado })
  return efeitos
}
