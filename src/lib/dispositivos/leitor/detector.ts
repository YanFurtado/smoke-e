// Detector de leitura do leitor de código de barras USB ("keyboard wedge").
//
// Adaptado de erp-system/src/lib/use-leitor-usb.ts. Leitores como Elgin
// BS-313, Bematech BR-400 e Kaiomy HBS-310 funcionam como teclado: digitam o
// código inteiro em poucos milissegundos e terminam com Enter. O que separa o
// bipe da digitação é a VELOCIDADE: rajada de 6 ou mais caracteres, com
// intervalos curtos, terminada em Enter, é leitura.
//
// Puro (sem DOM): recebe a tecla e o instante, devolve o código quando a
// rajada fecha. O hook `useLeitorCodigo` liga isto ao teclado da página.

export interface OpcoesDetector {
  /** Intervalo máximo entre teclas da mesma rajada. Humano raramente digita abaixo de ~120 ms por tecla. */
  intervaloMaxMs?: number
  /** Menor código aceito. EAN-8 é o menor comum em loja. */
  tamanhoMin?: number
  /** Teclas que fecham a leitura. Padrão: Enter (alguns leitores vêm com Tab). */
  terminadores?: readonly string[]
}

export const PADRAO_DETECTOR: Required<OpcoesDetector> = {
  intervaloMaxMs: 60,
  tamanhoMin: 6,
  terminadores: ['Enter'],
}

export class DetectorLeitor {
  private buffer = ''
  private ultimo = Number.NEGATIVE_INFINITY
  private readonly o: Required<OpcoesDetector>

  constructor(opcoes: OpcoesDetector = {}) {
    this.o = {
      intervaloMaxMs: opcoes.intervaloMaxMs ?? PADRAO_DETECTOR.intervaloMaxMs,
      tamanhoMin: opcoes.tamanhoMin ?? PADRAO_DETECTOR.tamanhoMin,
      terminadores: opcoes.terminadores ?? PADRAO_DETECTOR.terminadores,
    }
  }

  /**
   * Uma tecla. Devolve o código lido quando a tecla fecha uma rajada válida;
   * senão `null`. `comModificador` = Ctrl, Alt ou Meta apertado (atalho, não leitura).
   */
  tecla(tecla: string, instanteMs: number, comModificador = false): string | null {
    if (instanteMs - this.ultimo > this.o.intervaloMaxMs) this.buffer = ''
    this.ultimo = instanteMs

    if (this.o.terminadores.includes(tecla)) {
      const codigo = this.buffer
      this.buffer = ''
      return codigo.length >= this.o.tamanhoMin ? codigo : null
    }
    if (comModificador) {
      this.buffer = ''
      return null
    }
    if (tecla.length === 1) this.buffer += tecla
    else if (tecla !== 'Shift') this.buffer = ''
    return null
  }

  /** Quantos caracteres estão na rajada em curso. */
  get emCurso(): number {
    return this.buffer.length
  }

  limpar() {
    this.buffer = ''
    this.ultimo = Number.NEGATIVE_INFINITY
  }
}
