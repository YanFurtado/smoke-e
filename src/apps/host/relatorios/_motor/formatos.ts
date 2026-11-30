// Formatos dos relatórios (pt-BR). Dinheiro sempre em centavos inteiros para a soma bater.
// Datas e horas vêm do servidor e são mostradas no fuso da loja (America/Recife).

import type { EmpresaEmissora, ValorCelula } from './tipos'

export const FUSO_LOJA = 'America/Recife'

/** Reais (número ou texto "1234.5") em centavos inteiros. Vazio ou inválido = null. */
export function centavos(v: ValorCelula): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  if (typeof v === 'string') {
    const t = v.trim()
    const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(t)
    if (!m) return null
    const inteiro = Number(m[2])
    const dec = (m[3] ?? '').padEnd(3, '0')
    // arredonda a 3ª casa (metade para longe do zero)
    let c = inteiro * 100 + Number(dec.slice(0, 2)) + (Number(dec[2]) >= 5 ? 1 : 0)
    if (m[1]) c = -c
    return c
  }
  if (!Number.isFinite(v)) return null
  return Math.round(v * 100)
}

/** Número a partir do valor da célula (aceita texto numérico do PostgREST). */
export function numero(v: ValorCelula): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function milhar(digitos: string): string {
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/** 1248050 -> "12.480,50" (sem "R$": a coluna já diz que é valor). */
export function formatarDinheiro(c: number): string {
  const neg = c < 0
  const a = Math.abs(Math.round(c))
  const txt = milhar(String(Math.floor(a / 100))) + ',' + String(a % 100).padStart(2, '0')
  return neg ? '-' + txt : txt
}

/** Com o símbolo: "R$ 12.480,50". */
export function formatarReais(c: number): string {
  const t = formatarDinheiro(c)
  return t.startsWith('-') ? '-R$ ' + t.slice(1) : 'R$ ' + t
}

export function formatarInteiro(n: number): string {
  const neg = n < 0
  const t = milhar(String(Math.abs(Math.round(n))))
  return neg ? '-' + t : t
}

export function formatarDecimal(n: number, casas: number): string {
  if (casas <= 0) return formatarInteiro(n)
  const neg = n < 0
  const fator = 10 ** casas
  const a = Math.round(Math.abs(n) * fator)
  const t = milhar(String(Math.floor(a / fator))) + ',' + String(a % fator).padStart(casas, '0')
  return neg ? '-' + t : t
}

/** 0.2138 -> "21,4%". */
export function formatarPercentual(fracao: number, casas = 1): string {
  return formatarDecimal(fracao * 100, casas) + '%'
}

// ---------------------------------------------------------------------------
// Datas

export interface PartesData {
  ano: number
  mes: number
  dia: number
  hora: number
  minuto: number
  segundo: number
}

const fmtPartes = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO_LOJA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** Partes da data/hora no fuso da loja, a partir de um timestamptz ISO do servidor. */
export function partesNaLoja(iso: string): PartesData | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p: Record<string, number> = {}
  for (const parte of fmtPartes.formatToParts(d)) {
    if (parte.type !== 'literal') p[parte.type] = Number(parte.value)
  }
  return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour === 24 ? 0 : p.hour, minuto: p.minute, segundo: p.second }
}

const dois = (n: number) => String(n).padStart(2, '0')

/** Data da loja ('AAAA-MM-DD') de um timestamptz do servidor. */
export function dataNaLoja(iso: string): string | null {
  const p = partesNaLoja(iso)
  return p ? `${p.ano}-${dois(p.mes)}-${dois(p.dia)}` : null
}

/** 'AAAA-MM-DD' -> partes, conferindo se a data existe (31/02 é recusada). */
export function lerDataIso(texto: string): { ano: number; mes: number; dia: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
  if (!m) return null
  const ano = Number(m[1])
  const mes = Number(m[2])
  const dia = Number(m[3])
  if (mes < 1 || mes > 12 || dia < 1 || ano < 1900) return null
  if (dia > diasNoMes(ano, mes)) return null
  return { ano, mes, dia }
}

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

/** 'AAAA-MM-DD' -> "01/11/2026" (ou "01/11" sem o ano). Data já é da loja, não muda de fuso. */
export function formatarData(texto: string, semAno = false): string {
  const p = lerDataIso(texto.slice(0, 10))
  if (!p) return texto
  return semAno ? `${dois(p.dia)}/${dois(p.mes)}` : `${dois(p.dia)}/${dois(p.mes)}/${p.ano}`
}

/** Timestamptz ISO -> "01/11/2026 08:12" no fuso da loja (ou "01/11 08:12"). */
export function formatarDataHora(iso: string, semAno = false): string {
  const p = partesNaLoja(iso)
  if (!p) return iso
  const data = semAno ? `${dois(p.dia)}/${dois(p.mes)}` : `${dois(p.dia)}/${dois(p.mes)}/${p.ano}`
  return `${data} ${dois(p.hora)}:${dois(p.minuto)}`
}

/** "01/11/2026" -> 'AAAA-MM-DD'; null se incompleta ou inexistente. */
export function lerDataBr(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
  if (!m) return null
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  return lerDataIso(iso) ? iso : null
}

/** Soma dias a uma data 'AAAA-MM-DD' (calendário puro, sem fuso). */
export function somarDias(texto: string, dias: number): string {
  const p = lerDataIso(texto)
  if (!p) return texto
  const d = new Date(Date.UTC(p.ano, p.mes - 1, p.dia + dias))
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`
}

/** CNPJ de 14 dígitos -> "00.000.000/0000-00"; sem CNPJ, "CNPJ a informar" (P3). */
export function descreverCnpj(cnpj: string | null): string {
  if (!cnpj || !/^\d{14}$/.test(cnpj)) return 'CNPJ a informar'
  return `CNPJ ${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`
}

/** "Loja PNZ · Petrolina-PE · CNPJ a informar" (sem cidade, só a loja e o CNPJ). */
export function descreverLocal(e: EmpresaEmissora): string {
  const cidade = e.cidade ? ` · ${e.cidade}${e.uf ? `-${e.uf}` : ''}` : ''
  return `Loja ${e.loja}${cidade} · ${descreverCnpj(e.cnpj)}`
}
