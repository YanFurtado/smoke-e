// promover: indicador de passos no rodapé de uma janela em duas etapas ("1 Motivo · 2 Senha do supervisor").
// Some no celular (o rodapé ali é só o botão).
import { cx } from '@/ui'

export function Passos({ passos, atual }: { passos: string[]; atual: number }) {
  return (
    <ol aria-label="Passos" className="mr-auto flex min-w-0 items-center gap-4 text-celula max-tablet:hidden">
      {passos.map((p, i) => (
        <li key={p} aria-current={i + 1 === atual ? 'step' : undefined} className={cx('flex items-center gap-2', i + 1 === atual ? 'text-tinta' : 'text-apagado')}>
          <span
            aria-hidden
            className={cx('inline-flex size-[22px] items-center justify-center rounded-full text-meta font-medium', i + 1 === atual ? 'bg-tinta text-sobre-escuro' : 'bg-campo text-apagado')}
          >
            {i + 1}
          </span>
          {p}
        </li>
      ))}
    </ol>
  )
}
