/*
  Série do gráfico "Faturamento por dia" (O02): uma linha por loja, um ponto por dia do período, com 0 nos dias sem
  venda. Em períodos longos (este ano) os dias viram meses, para o gráfico não ter 300 pontos.
*/
import { corDaLoja } from '../_comum/cores'
import { diaMes, diasEntre, somarDias } from '../_comum/formato'
import type { SerieLinha } from '../_comum/graficos'

export interface VendaDoDia {
  dia: string
  loja: string
  total: number
}

export interface SerieDoPeriodo {
  rotulos: string[]
  series: SerieLinha[]
  /** 'dia' ou 'mes' (períodos com mais de 62 dias). */
  unidade: 'dia' | 'mes'
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function montarSerie(de: string, ate: string, porDia: VendaDoDia[], lojas: string[]): SerieDoPeriodo {
  const dias = Math.max(0, diasEntre(de, ate)) + 1
  const porMes = dias > 62
  const chaves: string[] = []
  for (let i = 0; i < dias; i++) {
    const d = somarDias(de, i)
    const c = porMes ? d.slice(0, 7) : d
    if (chaves[chaves.length - 1] !== c) chaves.push(c)
  }
  const soma = new Map<string, number>()
  for (const p of porDia) {
    const c = porMes ? p.dia.slice(0, 7) : p.dia
    const k = `${p.loja}|${c}`
    soma.set(k, (soma.get(k) ?? 0) + (Number(p.total) || 0))
  }
  return {
    unidade: porMes ? 'mes' : 'dia',
    rotulos: chaves.map((c) => (porMes ? `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(2, 4)}` : diaMes(c))),
    series: lojas.map((l) => ({
      nome: `Loja ${l}`,
      cor: corDaLoja(l),
      valores: chaves.map((c) => Math.round((soma.get(`${l}|${c}`) ?? 0) * 100) / 100),
    })),
  }
}
