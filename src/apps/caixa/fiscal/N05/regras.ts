// N05 · regras da fila de contingência, sem tela e sem banco. O que aqui é "a confirmar" depende do contador e da regra da UF.
//
// O prazo de transmissão da NFC-e emitida em contingência offline é de 24 h, contado da hora em que a nota entrou em contingência
// (nfce.dh_cont; na falta dela, a hora de emissão do XML). Os dois números do destaque (atenção e urgente) são nossos, para o operador
// enxergar a fila antes do fim do prazo. TUDO ISTO É "A CONFIRMAR" com o contador: o prazo exato e o que acontece depois dele (a SEFAZ pode
// recusar a nota vencida; o contador diz se reemite, se inutiliza o número ou se transmite assim mesmo).
//
// A hora que entra na conta é SEMPRE a do servidor (useHoraServidor, o relógio da moldura). Nunca a do computador. Esta tela só MOSTRA o prazo:
// quem decide o que fazer com uma nota vencida é o contador, e o banco guarda a hora de entrada em contingência.

/** Prazo da SEFAZ para transmitir a nota de contingência. A confirmar com o contador. */
export const PRAZO_HORAS = 24
/** Daqui para o fim do prazo a linha ganha destaque âmbar (a confirmar). */
export const ATENCAO_MIN = 6 * 60
/** Daqui para o fim do prazo a linha ganha destaque vermelho (a confirmar). */
export const URGENTE_MIN = 60

export const MS_MINUTO = 60_000
export const MS_PRAZO = PRAZO_HORAS * 60 * MS_MINUTO

export type NivelPrazo = 'folga' | 'atencao' | 'urgente' | 'vencido'

export interface Prazo {
  /** Instante em que o prazo termina (ms). */
  limite: number
  /** Quanto falta (ms); negativo = vencido há tanto. */
  restanteMs: number
  nivel: NivelPrazo
}

/** A hora em que a nota entrou em contingência: dh_cont, ou a emissão do XML quando o banco ainda não gravou a primeira. */
export function inicioDaContingencia(n: { dhCont: string | null; dhEmi: string | null }): string | null {
  return n.dhCont ?? n.dhEmi
}

/** Prazo da nota na hora do servidor. null quando não há como contar (sem a hora de início ou sem a hora do servidor). */
export function prazoDaContingencia(inicioIso: string | null, agoraMs: number | null): Prazo | null {
  if (!inicioIso || agoraMs === null) return null
  const inicio = Date.parse(inicioIso)
  if (Number.isNaN(inicio)) return null
  const limite = inicio + MS_PRAZO
  const restanteMs = limite - agoraMs
  const min = restanteMs / MS_MINUTO
  const nivel: NivelPrazo = restanteMs <= 0 ? 'vencido' : min <= URGENTE_MIN ? 'urgente' : min <= ATENCAO_MIN ? 'atencao' : 'folga'
  return { limite, restanteMs, nivel }
}

function duracao(ms: number): string {
  const total = Math.max(0, Math.floor(ms / MS_MINUTO))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return `${h} h ${String(m).padStart(2, '0')} min`
}

/** "23 h 59 min", "42 min", "menos de 1 min" ou "vencido há 2 h 05 min". */
export function textoDoPrazo(p: Prazo | null): string {
  if (!p) return 'Calculando'
  if (p.restanteMs <= 0) return `Vencido há ${duracao(-p.restanteMs)}`
  if (p.restanteMs < MS_MINUTO) return 'Menos de 1 min'
  return duracao(p.restanteMs)
}

/** A nota mais perto do fim (ou já vencida) primeiro; sem prazo calculável por último. */
export function ordemDaFila<T extends { dhCont: string | null; dhEmi: string | null; numero: number }>(notas: T[]): T[] {
  const inicio = (n: T) => Date.parse(inicioDaContingencia(n) ?? '') || Number.POSITIVE_INFINITY
  return [...notas].sort((a, b) => inicio(a) - inicio(b) || a.numero - b.numero)
}

export type SituacaoDaLinha =
  /** Esperando a vez ou o operador. */
  | { tipo: 'aguardando' }
  /** Esta tela está transmitindo a nota agora. */
  | { tipo: 'transmitindo' }
  /** A SEFAZ respondeu e recusou: cStat e motivo ficam à vista, a nota continua na fila. */
  | { tipo: 'recusada'; cstat: string; motivo: string | null }
  /** A tentativa não teve resposta (SEFAZ fora do ar): tenta de novo. */
  | { tipo: 'sem_resposta'; motivo: string }
  /** O que a função devolveu de erro (sem XML, sem certificado…). */
  | { tipo: 'erro'; motivo: string }
  /** A SEFAZ autorizou nesta tela; a linha sai da fila na próxima leitura. */
  | { tipo: 'autorizada' }

/** O que o banco já diz da nota: cStat preenchido numa nota ainda em contingência é resposta da SEFAZ (a emissão em contingência não grava cStat). */
export function situacaoDoBanco(n: { cstat: string | null; xmotivo: string | null }): SituacaoDaLinha {
  if (n.cstat && n.cstat.trim()) return { tipo: 'recusada', cstat: n.cstat.trim(), motivo: n.xmotivo }
  return { tipo: 'aguardando' }
}

export type TomDaLinha = 'positivo' | 'aviso' | 'erro' | 'apagado'

export function rotuloDaSituacao(s: SituacaoDaLinha, prazo: Prazo | null): { tom: TomDaLinha; texto: string } {
  switch (s.tipo) {
    case 'transmitindo':
      return { tom: 'aviso', texto: 'Transmitindo' }
    case 'autorizada':
      return { tom: 'positivo', texto: 'Autorizada' }
    case 'recusada':
      return { tom: 'erro', texto: `SEFAZ recusou ${s.cstat}` }
    case 'sem_resposta':
      return { tom: 'aviso', texto: 'Sem resposta da SEFAZ' }
    case 'erro':
      return { tom: 'erro', texto: 'Não transmitida' }
    case 'aguardando':
      return prazo?.nivel === 'vencido' ? { tom: 'erro', texto: 'Prazo vencido' } : { tom: 'aviso', texto: 'Aguardando' }
  }
}

/** Quantas notas da fila já passaram do prazo ou estão no destaque vermelho. */
export function contarUrgentes(prazos: (Prazo | null)[]): number {
  return prazos.filter((p) => p && (p.nivel === 'urgente' || p.nivel === 'vencido')).length
}
