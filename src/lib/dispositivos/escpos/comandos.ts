// Comandos ESC/POS crus (padrão Epson, aceito pelas térmicas de balcão).
// Cada função devolve os bytes do comando; quem junta é `gerarEscPos`.

import type { Alinhamento, CorrecaoQr } from '../documento/documento'

export const ESC = 0x1b
export const GS = 0x1d
export const LF = 0x0a

/** ESC @ — volta a impressora ao estado inicial (esquerda, sem negrito, tamanho normal). */
export const inicializar = (): number[] => [ESC, 0x40]

/** ESC t n — tabela de caracteres (2 = PC850, 3 = PC860). */
export const tabelaCaracteres = (n: number): number[] => [ESC, 0x74, n]

/** ESC E n — negrito. */
export const negrito = (ligado: boolean): number[] => [ESC, 0x45, ligado ? 1 : 0]

/** ESC a n — alinhamento (0 esquerda, 1 centro, 2 direita). */
export const alinhar = (a: Alinhamento): number[] => [ESC, 0x61, a === 'esquerda' ? 0 : a === 'centro' ? 1 : 2]

/** GS ! n — largura e altura do caractere (1 a 8 vezes). */
export const tamanho = (largura: number, altura: number): number[] => [GS, 0x21, ((largura - 1) << 4) | (altura - 1)]

/** ESC d n — avança n linhas. */
export const avancarLinhas = (n: number): number[] => [ESC, 0x64, n]

/**
 * GS V m n (função B) — leva o papel até a guilhotina, avança n pontos e corta.
 * m = 66 corte parcial, 65 corte total.
 */
export const cortar = (parcial: boolean, avanco = 3): number[] => [GS, 0x56, parcial ? 66 : 65, avanco]

/**
 * ESC p m t1 t2 — pulso da gaveta ligada na impressora.
 * m = 0 pino 2, 1 pino 5; t1 = tempo ligado e t2 = desligado, em unidades de 2 ms.
 */
export const pulsoGaveta = (pino: 2 | 5 = 2, ligadoMs = 50, desligadoMs = 500): number[] => [
  ESC,
  0x70,
  pino === 5 ? 1 : 0,
  Math.max(1, Math.min(255, Math.round(ligadoMs / 2))),
  Math.max(1, Math.min(255, Math.round(desligadoMs / 2))),
]

// ---------- código de barras ----------

/** GS H n — legenda (0 sem, 2 embaixo). */
export const legendaBarras = (embaixo: boolean): number[] => [GS, 0x48, embaixo ? 2 : 0]
/** GS f n — fonte da legenda (0 = A). */
export const fonteLegenda = (): number[] => [GS, 0x66, 0]
/** GS h n — altura em pontos. */
export const alturaBarras = (pontos: number): number[] => [GS, 0x68, pontos]
/** GS w n — largura do módulo (2 a 6). */
export const larguraBarras = (n: number): number[] => [GS, 0x77, n]
/** GS k m n d… (formato B): 67 = EAN-13, 73 = CODE128. */
export const imprimirBarras = (m: 67 | 73, dados: number[]): number[] => [GS, 0x6b, m, dados.length, ...dados]

// ---------- QR Code (GS ( k, função 165 a 181) ----------

const qr = (fn: number, ...parametros: number[]): number[] => {
  const tam = parametros.length + 2
  return [GS, 0x28, 0x6b, tam & 0xff, (tam >> 8) & 0xff, 0x31, fn, ...parametros]
}

/** Modelo 2. */
export const qrModelo = (): number[] => qr(0x41, 0x32, 0x00)
/** Tamanho do módulo, 1 a 16 pontos. */
export const qrModulo = (pontos: number): number[] => qr(0x43, pontos)
/** Correção: L 48, M 49, Q 50, H 51. */
export const qrCorrecao = (nivel: CorrecaoQr): number[] => qr(0x45, { L: 48, M: 49, Q: 50, H: 51 }[nivel])
/** Guarda os dados na memória do símbolo. */
export const qrGuardar = (dados: Uint8Array): number[] => {
  const tam = dados.length + 3
  return [GS, 0x28, 0x6b, tam & 0xff, (tam >> 8) & 0xff, 0x31, 0x50, 0x30, ...dados]
}
/** Imprime o símbolo guardado. */
export const qrImprimir = (): number[] => qr(0x51, 0x30)
