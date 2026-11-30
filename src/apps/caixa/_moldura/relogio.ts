// Hora do servidor no caixa. Funções puras: o ProvedorServidor (servidor.tsx) só junta as peças.
//
// A hora mostrada nunca vem do relógio do computador: cada sincronia pega agora() do banco e
// guarda o par (hora do servidor, relógio monotônico do navegador). Daí em diante a hora é
// servidor + tempo decorrido no relógio monotônico (performance.now), que não muda quando
// alguém mexe no relógio do Windows.

/** Fuso das lojas (o banco usa America/Recife em toda regra de data; LEM, na Bahia, tem o mesmo horário). */
export const FUSO_DA_LOJA = 'America/Recife'

export interface Sincronia {
  /** Hora do servidor (ms desde 1970) no instante `monotonicoMs`. */
  servidorMs: number
  /** Leitura do relógio monotônico (performance.now) no mesmo instante. */
  monotonicoMs: number
}

/**
 * Monta a sincronia a partir de uma ida e volta ao banco. A resposta do servidor é tomada
 * como do meio do caminho (metade do tempo de ida e volta).
 */
export function sincroniaDe(antesMs: number, depoisMs: number, servidorMs: number): Sincronia {
  const idaEVolta = Math.max(0, depoisMs - antesMs)
  return { servidorMs: servidorMs + idaEVolta / 2, monotonicoMs: depoisMs }
}

/** Hora do servidor agora, dada a última sincronia e a leitura atual do relógio monotônico. */
export function horaDoServidor(s: Sincronia, monotonicoAgoraMs: number): number {
  return s.servidorMs + (monotonicoAgoraMs - s.monotonicoMs)
}

/** Quanto falta para virar o próximo segundo (para o relógio trocar o número na hora certa). */
export function msAteProximoSegundo(ms: number): number {
  const resto = ((ms % 1000) + 1000) % 1000
  return resto === 0 ? 1000 : 1000 - resto
}

/**
 * Lê o timestamptz que o PostgREST devolve ("2026-11-30T15:56:59.610785-03:00").
 * Corta a fração em milissegundos, que é o que o Date entende em todos os navegadores.
 */
export function lerTimestamp(texto: string): number {
  const normal = texto
    .trim()
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/([+-]\d{2})$/, '$1:00') // "-03" vira "-03:00"
  const ms = Date.parse(normal)
  if (Number.isNaN(ms)) throw new Error(`Hora do servidor inválida: ${texto}`)
  return ms
}

const partesHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_DA_LOJA,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** "17:42:08" no fuso da loja. */
export function formatarHora(ms: number): string {
  const p = Object.fromEntries(partesHora.formatToParts(ms).map((x) => [x.type, x.value]))
  return `${p.hour}:${p.minute}:${p.second}`
}

const partesData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_DA_LOJA,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** "segunda, 24 de novembro de 2026" no fuso da loja (dia da semana sem o "-feira", como na tela). */
export function formatarData(ms: number): string {
  const p = Object.fromEntries(partesData.formatToParts(ms).map((x) => [x.type, x.value]))
  const semana = p.weekday.replace(/-feira$/, '')
  return `${semana}, ${p.day} de ${p.month} de ${p.year}`
}
