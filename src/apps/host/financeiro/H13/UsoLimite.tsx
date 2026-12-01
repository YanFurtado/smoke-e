// promover
// Barra fina de uso do limite a prazo + porcentagem (H13; também cabe no H05 e no F1). O número vem do banco.
import { cx, numero } from '@/ui'
import { tomDoUso } from './regras'

const COR = { normal: 'bg-secundario', aviso: 'bg-aviso', erro: 'bg-erro' } as const

export function UsoLimite({ pct, limite }: { pct: number | null; limite: number }) {
  if (pct == null || limite <= 0) return <span className="text-meta text-apagado">Sem limite</span>
  const tom = tomDoUso(pct)
  const largura = Math.max(0, Math.min(100, pct))
  return (
    <span className="flex items-center gap-2.5" aria-label={`Uso do limite ${numero(Math.round(pct))}%`}>
      <span aria-hidden className="relative h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-campo">
        <span className={cx('absolute inset-y-0 left-0 rounded-full', COR[tom])} style={{ width: `${largura}%` }} />
      </span>
      <span className={cx('w-10 shrink-0 text-right font-mono text-meta', tom === 'erro' ? 'text-erro' : tom === 'aviso' ? 'text-aviso' : 'text-secundario')}>
        {numero(Math.round(pct))}%
      </span>
    </span>
  )
}
