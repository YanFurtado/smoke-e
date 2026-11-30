// Códigos de barras: validação e codificação comuns à térmica e ao HTML.
//
// A térmica desenha as barras sozinha (GS k); o HTML precisa das larguras.
// Os dois partem da mesma escolha de conjunto do CODE128 (B para texto, C para
// número de tamanho par), para o código impresso ser o mesmo nos dois caminhos.

export class ErroCodigoBarras extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ErroCodigoBarras'
  }
}

// ---------- CODE128 ----------

/**
 * Larguras (barra, espaço, barra, espaço, barra, espaço) de cada valor 0–105;
 * 106 é a parada (7 elementos). Cada símbolo soma 11 módulos; a parada, 13.
 */
export const PADROES_CODE128: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

const INICIO_B = 104
const INICIO_C = 105
const PARADA = 106

export type ConjuntoCode128 = 'B' | 'C'

export interface Code128 {
  conjunto: ConjuntoCode128
  /** Valores dos símbolos: início, dados, verificador e parada. */
  valores: number[]
}

/** Só números, tamanho par e pelo menos 4 dígitos vai no conjunto C (metade da largura). */
export function conjuntoCode128(dados: string): ConjuntoCode128 {
  return /^\d+$/.test(dados) && dados.length % 2 === 0 && dados.length >= 4 ? 'C' : 'B'
}

export function codificarCode128(dados: string): Code128 {
  if (!dados) throw new ErroCodigoBarras('Código de barras vazio')
  const conjunto = conjuntoCode128(dados)
  const valores: number[] = []
  if (conjunto === 'C') {
    valores.push(INICIO_C)
    for (let i = 0; i < dados.length; i += 2) valores.push(Number(dados.slice(i, i + 2)))
  } else {
    valores.push(INICIO_B)
    for (const ch of dados) {
      const c = ch.charCodeAt(0)
      if (c < 32 || c > 126) throw new ErroCodigoBarras(`Caractere fora do CODE128: "${ch}"`)
      valores.push(c - 32)
    }
  }
  const soma = valores.reduce((acc, v, i) => acc + v * (i === 0 ? 1 : i), 0)
  valores.push(soma % 103, PARADA)
  return { conjunto, valores }
}

/** Larguras em módulos, alternando barra e espaço (começa em barra). */
export function modulosCode128(dados: string): number[] {
  return codificarCode128(dados).valores.flatMap((v) => [...PADROES_CODE128[v]].map(Number))
}

/** Dados no formato do comando GS k 73 da térmica: "{B" + texto ou "{C" + bytes 0–99. */
export function dadosEscPosCode128(dados: string): number[] {
  const conjunto = conjuntoCode128(dados)
  if (conjunto === 'C') {
    const pares: number[] = []
    for (let i = 0; i < dados.length; i += 2) pares.push(Number(dados.slice(i, i + 2)))
    return [0x7b, 0x43, ...pares]
  }
  codificarCode128(dados) // valida
  const bytes: number[] = [0x7b, 0x42]
  for (const ch of dados) {
    const c = ch.charCodeAt(0)
    if (c === 0x7b) bytes.push(0x7b, 0x7b) // "{" vira "{{" (senão é lido como troca de conjunto)
    else bytes.push(c)
  }
  return bytes
}

// ---------- EAN-13 ----------

const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111']
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100']
const EAN_PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

export function digitoEan13(doze: string): number {
  let soma = 0
  for (let i = 0; i < 12; i++) soma += Number(doze[i]) * (i % 2 === 0 ? 1 : 3)
  return (10 - (soma % 10)) % 10
}

/** Aceita 12 dígitos (calcula o verificador) ou 13 (confere). Devolve os 13. */
export function validarEan13(dados: string): string {
  if (!/^\d{12,13}$/.test(dados)) throw new ErroCodigoBarras('EAN-13 tem 12 ou 13 dígitos')
  const dv = digitoEan13(dados.slice(0, 12))
  if (dados.length === 13 && Number(dados[12]) !== dv) {
    throw new ErroCodigoBarras(`Dígito verificador do EAN-13 errado (esperado ${dv})`)
  }
  return dados.slice(0, 12) + dv
}

/** 95 módulos: "1" barra, "0" espaço. */
export function modulosEan13(dados: string): string {
  const d = validarEan13(dados)
  const paridade = EAN_PARIDADE[Number(d[0])]
  let bits = '101'
  for (let i = 1; i <= 6; i++) bits += (paridade[i - 1] === 'L' ? EAN_L : EAN_G)[Number(d[i])]
  bits += '01010'
  for (let i = 7; i <= 12; i++) bits += EAN_R[Number(d[i])]
  return bits + '101'
}
