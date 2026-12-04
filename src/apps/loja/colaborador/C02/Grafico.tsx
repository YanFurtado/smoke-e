/* Barras das vendas dos últimos 14 dias (SVG simples, sem biblioteca). */
import { reais, useTamanho } from '@/ui'
import { diaMes } from '../_comum/formato'
import { escalaDoEixo, type PontoDoGrafico } from './resumo'

const milhar = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} mil` : String(Math.round(v)))

export function GraficoDeVendas({ pontos }: { pontos: PontoDoGrafico[] }) {
  const celular = useTamanho() === 'celular'
  const W = celular ? 320 : 560
  const H = celular ? 190 : 170
  const esquerda = celular ? 46 : 44
  const base = 24
  const { topo } = escalaDoEixo(pontos.map((p) => p.valor))
  const larg = (W - esquerda) / Math.max(pontos.length, 1)
  const passo = celular ? 3 : 2
  const total = pontos.reduce((s, p) => s + p.valor, 0)
  const altura = (v: number) => (v / topo) * (H - base - 10)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Vendas por dia nos últimos ${pontos.length} dias: ${reais(total)} no total`} className="h-auto w-full overflow-visible">
      {[0, topo / 2, topo].map((v) => {
        const y = H - base - altura(v)
        return (
          <g key={v}>
            <line x1={esquerda} x2={W} y1={y} y2={y} className="stroke-loja-linha" strokeWidth={1} />
            <text x={esquerda - 6} y={y + 3} textAnchor="end" className="fill-loja-apagado" fontSize={celular ? 10 : 11}>
              {milhar(v)}
            </text>
          </g>
        )
      })}
      {pontos.map((p, i) => {
        const h = altura(p.valor)
        const x = esquerda + i * larg + 4
        return (
          <g key={p.dia}>
            <rect x={x} y={H - base - h} width={Math.max(larg - 8, 2)} height={p.valor ? Math.max(h, 2) : 0} rx={3} className="fill-loja-verde">
              <title>{`${diaMes(p.dia)}: ${reais(p.valor)}`}</title>
            </rect>
            {(pontos.length - 1 - i) % passo === 0 && (
              <text x={x + (larg - 8) / 2} y={H - 6} textAnchor="middle" className="fill-loja-apagado" fontSize={celular ? 10 : 11}>
                {diaMes(p.dia)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
