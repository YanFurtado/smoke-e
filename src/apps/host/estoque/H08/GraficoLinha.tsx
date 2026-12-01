// promover
// Gráfico de linha mínimo (evolução do custo ou do preço): linha fina, pontos, último ponto cheio, rótulos
// do primeiro e do último mês embaixo, em Menlo. Sem cor de aplicativo (é dado, não ação).
import { cx } from '@/ui'

export interface PontoGrafico {
  valor: number
  /** Texto para leitor de tela e título do ponto. Ex.: "18/11/2026 · R$ 7,70". */
  rotulo: string
}

export interface GraficoLinhaProps {
  pontos: PontoGrafico[]
  /** Rótulo da esquerda e da direita embaixo (ex.: "mar/25", "nov/26"). */
  inicio?: string
  fim?: string
  /** Nome do gráfico para leitor de tela. */
  titulo: string
  className?: string
}

const L = 400
const A = 64
const M = 6

export function GraficoLinha({ pontos, inicio, fim, titulo, className }: GraficoLinhaProps) {
  if (pontos.length === 0) return null
  const valores = pontos.map((p) => p.valor)
  const min = Math.min(...valores)
  const max = Math.max(...valores)
  const faixa = max - min || 1
  const x = (i: number) => (pontos.length === 1 ? L / 2 : M + (i * (L - 2 * M)) / (pontos.length - 1))
  const y = (v: number) => (max === min ? A / 2 : A - M - ((v - min) / faixa) * (A - 2 * M))
  const linha = pontos.map((p, i) => `${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ')
  return (
    <figure className={cx('flex flex-col gap-1', className)}>
      <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" role="img" aria-label={titulo} className="h-16 w-full overflow-visible">
        <polyline points={linha} fill="none" stroke="var(--color-secundario)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Pontos fora do SVG esticado, para continuarem redondos em qualquer largura */}
      <div aria-hidden className="relative -mt-[68px] h-16">
        {pontos.map((p, i) => {
          const ultimo = i === pontos.length - 1
          return (
            <span
              key={i}
              title={p.rotulo}
              className={cx(
                'absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-secundario',
                ultimo ? 'bg-tinta' : 'bg-cartao',
              )}
              style={{ left: `${(x(i) / L) * 100}%`, top: `${(y(p.valor) / A) * 100}%` }}
            />
          )
        })}
      </div>
      {(inicio || fim) && (
        <figcaption className="mt-1 flex justify-between font-mono text-meta text-apagado">
          <span>{inicio}</span>
          <span>{fim}</span>
        </figcaption>
      )}
    </figure>
  )
}
