/*
  Situações do pedido do site (pedidos_site.situacao) e como aparecem na tela. A cor sempre vem com o nome escrito.
  Ordem do fluxo: novo → confirmado → separado → pronto (retirada) ou a_caminho (entrega) → concluido; cancelado sai de qualquer ponto.
*/
import type { PedidoSite } from '@/lib/rpc'

export type SituacaoPedido = PedidoSite['situacao']

export const SITUACOES: { valor: SituacaoPedido; rotulo: string; cor: string }[] = [
  { valor: 'novo', rotulo: 'Novo', cor: '#a87700' },
  { valor: 'confirmado', rotulo: 'Confirmado', cor: '#2f6db5' },
  { valor: 'separado', rotulo: 'Separado', cor: '#6a6d66' },
  { valor: 'pronto', rotulo: 'Pronto para retirada', cor: '#6b46c1' },
  { valor: 'a_caminho', rotulo: 'Saiu para entrega', cor: '#1d7f8a' },
  { valor: 'concluido', rotulo: 'Concluído', cor: '#2b7d50' },
  { valor: 'cancelado', rotulo: 'Cancelado', cor: '#c62f32' },
]

/** Situações de pedido em andamento (as que ainda seguram a reserva da Frente). */
export const EM_ANDAMENTO: SituacaoPedido[] = ['novo', 'confirmado', 'separado', 'pronto', 'a_caminho']

export function dadosDaSituacao(s: string) {
  return SITUACOES.find((x) => x.valor === s) ?? { valor: s as SituacaoPedido, rotulo: s, cor: '#6a6d66' }
}

export function SituacaoDoPedido({ situacao, curta }: { situacao: string; curta?: boolean }) {
  const s = dadosDaSituacao(situacao)
  const rotulo = curta ? (s.valor === 'pronto' ? 'Pronto' : s.valor === 'a_caminho' ? 'A caminho' : s.rotulo) : s.rotulo
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <i aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: s.cor }} />
      {rotulo}
    </span>
  )
}

export function nomeDoCanal(origem: PedidoSite['origem']): string {
  return origem === 'balcao' ? 'Balcão' : origem === 'link' ? 'Link' : 'Site'
}
