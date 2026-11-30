// Modelo de documento da bobina 80 mm.
//
// Quem imprime (cupom DAV, comprovante de fechamento, recibo, DANFE NFC-e) monta
// um Documento uma vez só. O mesmo Documento vira bytes ESC/POS (app instalado,
// WebUSB, Web Serial) ou uma página HTML de 80 mm (impressão do navegador).
// O Documento é um objeto simples e serializável: dá para guardar, mandar ao
// app instalado ou reimprimir depois sem montar de novo.

export type Alinhamento = 'esquerda' | 'centro' | 'direita'

/** 1 = normal; 2 = dobro de largura e altura (metade das colunas). */
export type Tamanho = 1 | 2

export type FormatoBarras = 'CODE128' | 'EAN13'

/** Nível de correção do QR Code. NFC-e usa M. */
export type CorrecaoQr = 'L' | 'M' | 'Q' | 'H'

export interface Estilo {
  negrito: boolean
  alinhar: Alinhamento
  tamanho: Tamanho
}

export type Bloco =
  | { tipo: 'texto'; texto: string; estilo: Estilo }
  | { tipo: 'colunas'; esquerda: string; direita: string; estilo: Estilo }
  | { tipo: 'separador'; caractere: string }
  | {
      tipo: 'codigo_barras'
      dados: string
      formato: FormatoBarras
      /** Altura em pontos da impressora (8 pontos = 1 mm). */
      altura: number
      /** Largura do módulo em pontos (2 a 6). */
      largura: number
      /** Texto legível embaixo das barras. */
      legenda: boolean
      alinhar: Alinhamento
    }
  | {
      tipo: 'qrcode'
      dados: string
      /** Tamanho do módulo em pontos (1 a 16). */
      modulo: number
      correcao: CorrecaoQr
      alinhar: Alinhamento
    }
  | { tipo: 'avanco'; linhas: number }
  | { tipo: 'corte'; parcial: boolean }

export interface Documento {
  versao: 1
  /** Colunas da fonte normal. 48 na bobina de 80 mm (fonte A); algumas impressoras usam 42. */
  colunas: number
  /** Nome do trabalho na fila de impressão e título da página HTML. */
  titulo: string
  blocos: Bloco[]
}

export const COLUNAS_80MM = 48

const ESTILO_INICIAL: Estilo = { negrito: false, alinhar: 'esquerda', tamanho: 1 }

export class ErroDocumento extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ErroDocumento'
  }
}

/**
 * Montador com estado de estilo, no jeito de uma impressora: liga negrito,
 * escreve, desliga. Cada bloco guarda o estilo que estava valendo.
 *
 * ```ts
 * const doc = criarDocumento({ titulo: 'DAV 000482' })
 *   .centro().negrito().linha('SMOKE HOUSE TABACARIA').negrito(false)
 *   .esquerda().separador()
 *   .colunas('DAV 000482', '24/11/2026 17:46')
 *   .cortar()
 *   .documento()
 * ```
 */
export class MontadorDocumento {
  private estilo: Estilo = { ...ESTILO_INICIAL }
  private readonly blocos: Bloco[] = []
  /** Colunas da fonte normal neste papel. */
  readonly colunasPapel: number
  private readonly titulo: string

  constructor(opcoes: { colunas?: number; titulo?: string } = {}) {
    const colunas = opcoes.colunas ?? COLUNAS_80MM
    if (!Number.isInteger(colunas) || colunas < 24 || colunas > 64) {
      throw new ErroDocumento(`Colunas fora do limite (24 a 64): ${colunas}`)
    }
    this.colunasPapel = colunas
    this.titulo = opcoes.titulo ?? 'Smoke House'
  }

  /** Colunas disponíveis no tamanho atual (dobro = metade). */
  get largura(): number {
    return Math.floor(this.colunasPapel / this.estilo.tamanho)
  }

  alinhar(alinhamento: Alinhamento): this {
    this.estilo.alinhar = alinhamento
    return this
  }
  esquerda(): this {
    return this.alinhar('esquerda')
  }
  centro(): this {
    return this.alinhar('centro')
  }
  direita(): this {
    return this.alinhar('direita')
  }

  negrito(ligado = true): this {
    this.estilo.negrito = ligado
    return this
  }

  tamanho(tamanho: Tamanho): this {
    this.estilo.tamanho = tamanho
    return this
  }

  /** Volta ao estilo inicial: esquerda, sem negrito, tamanho normal. */
  normal(): this {
    this.estilo = { ...ESTILO_INICIAL }
    return this
  }

  /** Uma linha de texto (quebra por palavra se passar da largura; "\n" separa linhas). */
  linha(texto = ''): this {
    this.blocos.push({ tipo: 'texto', texto, estilo: { ...this.estilo } })
    return this
  }

  /** Texto à esquerda e valor à direita na mesma linha (ex.: "Subtotal ... 100,00"). */
  colunas(esquerda: string, direita: string): this {
    this.blocos.push({ tipo: 'colunas', esquerda, direita, estilo: { ...this.estilo } })
    return this
  }

  separador(caractere = '-'): this {
    if ([...caractere].length !== 1) throw new ErroDocumento('O separador é um caractere só')
    this.blocos.push({ tipo: 'separador', caractere })
    return this
  }

  codigoBarras(
    dados: string,
    opcoes: { formato?: FormatoBarras; altura?: number; largura?: number; legenda?: boolean } = {},
  ): this {
    const bloco: Bloco = {
      tipo: 'codigo_barras',
      dados,
      formato: opcoes.formato ?? 'CODE128',
      altura: opcoes.altura ?? 64,
      largura: opcoes.largura ?? 2,
      legenda: opcoes.legenda ?? true,
      alinhar: this.estilo.alinhar,
    }
    if (bloco.altura < 1 || bloco.altura > 255) throw new ErroDocumento('Altura do código de barras: 1 a 255 pontos')
    if (bloco.largura < 2 || bloco.largura > 6) throw new ErroDocumento('Largura do módulo do código de barras: 2 a 6')
    this.blocos.push(bloco)
    return this
  }

  qrcode(dados: string, opcoes: { modulo?: number; correcao?: CorrecaoQr } = {}): this {
    const modulo = opcoes.modulo ?? 4
    if (!dados) throw new ErroDocumento('QR Code sem dados')
    if (!Number.isInteger(modulo) || modulo < 1 || modulo > 16) throw new ErroDocumento('Módulo do QR Code: 1 a 16')
    this.blocos.push({ tipo: 'qrcode', dados, modulo, correcao: opcoes.correcao ?? 'M', alinhar: this.estilo.alinhar })
    return this
  }

  avancar(linhas = 1): this {
    if (!Number.isInteger(linhas) || linhas < 1 || linhas > 255) throw new ErroDocumento('Avanço: 1 a 255 linhas')
    this.blocos.push({ tipo: 'avanco', linhas })
    return this
  }

  /** Corta o papel. Parcial (deixa um ponto preso) é o padrão das impressoras de balcão. */
  cortar(opcoes: { parcial?: boolean } = {}): this {
    this.blocos.push({ tipo: 'corte', parcial: opcoes.parcial ?? true })
    return this
  }

  documento(): Documento {
    return {
      versao: 1,
      colunas: this.colunasPapel,
      titulo: this.titulo,
      blocos: this.blocos.map((b) => ('estilo' in b ? { ...b, estilo: { ...b.estilo } } : { ...b })),
    }
  }
}

export function criarDocumento(opcoes: { colunas?: number; titulo?: string } = {}): MontadorDocumento {
  return new MontadorDocumento(opcoes)
}

/** Junta documentos num trabalho só (ex.: duas vias). */
export function juntarDocumentos(docs: Documento[], titulo?: string): Documento {
  if (docs.length === 0) throw new ErroDocumento('Nada para juntar')
  const colunas = docs[0].colunas
  if (docs.some((d) => d.colunas !== colunas)) throw new ErroDocumento('Documentos com colunas diferentes')
  return { versao: 1, colunas, titulo: titulo ?? docs[0].titulo, blocos: docs.flatMap((d) => d.blocos) }
}
