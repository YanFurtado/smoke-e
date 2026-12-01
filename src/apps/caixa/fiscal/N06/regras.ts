// N06 · regras puras do cancelamento da NFC-e (testadas em N06.test.tsx).

/** Prazo da SEFAZ para cancelar a NFC-e, em minutos. PROVISÓRIO (30 min) até o contador confirmar PE e BA;
 * quem decide de verdade é o banco (fiscal_config.cancelamento_prazo_min, hora do servidor). */
export const PRAZO_PROVISORIO_MIN = 30

export const JUSTIFICATIVA_MIN = 15
export const JUSTIFICATIVA_MAX = 255

/** Milissegundos que faltam (negativo = prazo vencido), pela hora do servidor. */
export function prazoRestante(dhEmi: string, agoraServidor: string, prazoMin = PRAZO_PROVISORIO_MIN): number {
  return new Date(dhEmi).getTime() + prazoMin * 60_000 - new Date(agoraServidor).getTime()
}

/** "0 h 48 min" como na prévia; abaixo de 1 minuto mostra os segundos. */
export function formatarPrazo(ms: number): string {
  if (ms <= 0) return 'encerrado'
  const totalSeg = Math.floor(ms / 1000)
  if (totalSeg < 60) return `${totalSeg} s`
  const h = Math.floor(totalSeg / 3600)
  const min = Math.floor((totalSeg % 3600) / 60)
  return `${h} h ${min} min`
}

export function normalizarJustificativa(t: string): string {
  return t.trim().replace(/\s+/g, ' ')
}

export function erroJustificativa(t: string): string | undefined {
  const n = normalizarJustificativa(t).length
  if (n < JUSTIFICATIVA_MIN) return `Pelo menos ${JUSTIFICATIVA_MIN} caracteres`
  if (n > JUSTIFICATIVA_MAX) return `No máximo ${JUSTIFICATIVA_MAX} caracteres`
  return undefined
}

/** Até o banco estornar a venda junto com o cancelamento da NFC-e (fiscal_registrar_evento), o estoque e o caixa não voltam sozinhos. */
export const AVISO_ANTES_DE_CANCELAR = 'Cancelar a NFC-e não estorna a venda: depois, cancele a venda em DAVs emitidos.'
export const AVISO_VENDA_NAO_ESTORNADA = 'A venda não foi estornada: cancele a venda em DAVs emitidos.'
