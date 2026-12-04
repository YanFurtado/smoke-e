// promover: gráfico de linhas simples em SVG (sem biblioteca) para o painel dos donos.
import { reais } from '@/ui'

export interface SerieLinha {
  nome: string
  cor: string
  valores: number[]
}

/** Menor degrau "redondo" que deixa o eixo com até 4 divisões: 1.000, 2.500, 5.000… */
export function degrauDoEixo(maximo: number): number {
  const degraus = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000]
  return degraus.find((d) => maximo / d <= 4) ?? 200000
}

function rotuloEixo(v: number): string {
  if (v >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return String(Math.round(v))
}

/** Legenda das séries (a cor sozinha não basta: o nome vem escrito). */
export function LegendaSeries({ series }: { series: Pick<SerieLinha, 'nome' | 'cor'>[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] font-medium text-loja-secundario">
      {series.map((s) => (
        <li key={s.nome} className="inline-flex items-center gap-1.5">
          <i aria-hidden className="h-[3px] w-4 rounded-full" style={{ background: s.cor }} />
          {s.nome}
        </li>
      ))}
    </ul>
  )
}

/** Linhas por dia. Passe `descricao` com o resumo para leitor de tela (o gráfico em si é só imagem). */
export function GraficoLinha({ series, rotulos, descricao }: { series: SerieLinha[]; rotulos: string[]; descricao: string }) {
  const L = 640
  const A = 210
  const pe = 52
  const pd = 12
  const pt = 12
  const pb = 26
  const n = rotulos.length
  const maximo = Math.max(50, ...series.flatMap((s) => s.valores))
  const degrau = degrauDoEixo(maximo)
  const topo = Math.ceil(maximo / degrau) * degrau
  const X = (i: number) => pe + (n < 2 ? (L - pe - pd) / 2 : (i * (L - pe - pd)) / (n - 1))
  const Y = (v: number) => A - pb - (v / topo) * (A - pb - pt)
  const passo = Math.ceil(n / 7) || 1

  return (
    <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label={descricao} className="h-auto w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const v = topo * f
        return (
          <g key={f}>
            <line x1={pe} x2={L - pd} y1={Y(v)} y2={Y(v)} stroke="#e0ded6" strokeWidth={1} />
            <text x={pe - 8} y={Y(v) + 3.5} textAnchor="end" fontSize={11} fill="#6a6d66">
              {rotuloEixo(v)}
            </text>
          </g>
        )
      })}
      {rotulos.map((r, i) =>
        i % passo === 0 || i === n - 1 ? (
          <text key={`${r}-${i}`} x={X(i)} y={A - 7} textAnchor="middle" fontSize={11} fill="#6a6d66">
            {r}
          </text>
        ) : null,
      )}
      {series.map((s) => (
        <g key={s.nome}>
          <polyline
            fill="none"
            stroke={s.cor}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={s.valores.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}
          />
          {s.valores.map((v, i) => (
            <circle key={i} cx={X(i)} cy={Y(v)} r={n > 20 ? 2.5 : 3.5} fill={s.cor}>
              <title>{`${s.nome} · ${rotulos[i]}: ${reais(v)}`}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  )
}
