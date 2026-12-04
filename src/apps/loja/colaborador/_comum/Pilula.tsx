/*
  Pílula com bolinha (Novo, Confirmado, Paga, Esgotado, 2 un.). As cores seguem o protótipo; texto escuro ou
  da mesma família em fundo claro, para ler bem em tela pequena.
*/
import type { ReactNode } from 'react'
import { cx } from '@/ui'

export type TomPilula = 'amarelo' | 'azul' | 'roxo' | 'verde' | 'vermelho' | 'cinza'

const TONS: Record<TomPilula, string> = {
  amarelo: 'bg-[#fff1c2] text-[#6b4b00]',
  azul: 'bg-[#e1eafa] text-[#1f4a8a]',
  roxo: 'bg-[#ebe4fa] text-[#553499]',
  verde: 'bg-[#e0efe6] text-loja-verde-escuro',
  vermelho: 'bg-[#fbe3e3] text-[#a3232a]',
  cinza: 'bg-loja-campo text-loja-secundario',
}

export function Pilula({ tom, children, className }: { tom: TomPilula; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold', TONS[tom], className)}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}

export type SituacaoPedido = 'novo' | 'confirmado' | 'separado' | 'pronto' | 'a_caminho' | 'concluido' | 'cancelado'

export const ROTULO_DA_SITUACAO: Record<SituacaoPedido, string> = {
  novo: 'Novo',
  confirmado: 'Confirmado',
  separado: 'Separado',
  pronto: 'Pronto p/ retirada',
  a_caminho: 'Saiu p/ entrega',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
}

const TOM_DA_SITUACAO: Record<SituacaoPedido, TomPilula> = {
  novo: 'amarelo',
  confirmado: 'azul',
  separado: 'roxo',
  pronto: 'verde',
  a_caminho: 'verde',
  concluido: 'verde',
  cancelado: 'vermelho',
}

export function PilulaDaSituacao({ situacao }: { situacao: SituacaoPedido }) {
  return <Pilula tom={TOM_DA_SITUACAO[situacao] ?? 'cinza'}>{ROTULO_DA_SITUACAO[situacao] ?? situacao}</Pilula>
}

/** Pedido ainda em andamento (nem concluído nem cancelado). */
export const emAndamento = (s: SituacaoPedido) => s !== 'concluido' && s !== 'cancelado'
