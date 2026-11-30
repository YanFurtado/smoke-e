// Documento → bytes ESC/POS.

import { dadosEscPosCode128, validarEan13 } from '../barras/barras'
import { diagramar } from '../documento/diagramar'
import type { Alinhamento, Documento, Tamanho } from '../documento/documento'
import { codificarTexto, NUMERO_TABELA, type Codificacao } from './codificacao'
import * as c from './comandos'

export interface OpcoesEscPos {
  /** Padrão cp850. */
  codificacao?: Codificacao
  /** Corta no fim quando o documento não termina em corte. Padrão true. */
  cortarNoFim?: boolean
  /** Linhas em branco antes do corte automático. Padrão 2 (o GS V 66 já leva o papel até a guilhotina). */
  avancoAntesDoCorte?: number
}

class Saida {
  private partes: number[] = []
  private alinhamento: Alinhamento = 'esquerda'
  private emNegrito = false
  private tam: Tamanho = 1

  bytes(...grupos: (number[] | Uint8Array)[]) {
    for (const g of grupos) for (const b of g) this.partes.push(b)
  }

  /** Depois do ESC @ a impressora está na esquerda, sem negrito e no tamanho normal. */
  reiniciarEstado() {
    this.alinhamento = 'esquerda'
    this.emNegrito = false
    this.tam = 1
  }

  alinhar(a: Alinhamento) {
    if (a !== this.alinhamento) {
      this.bytes(c.alinhar(a))
      this.alinhamento = a
    }
  }
  negrito(n: boolean) {
    if (n !== this.emNegrito) {
      this.bytes(c.negrito(n))
      this.emNegrito = n
    }
  }
  tamanho(t: Tamanho) {
    if (t !== this.tam) {
      this.bytes(c.tamanho(t, t))
      this.tam = t
    }
  }

  resultado(): Uint8Array {
    return Uint8Array.from(this.partes)
  }
}

export function gerarEscPos(doc: Documento, opcoes: OpcoesEscPos = {}): Uint8Array {
  const codificacao = opcoes.codificacao ?? 'cp850'
  const s = new Saida()
  s.bytes(c.inicializar())
  s.reiniciarEstado()
  if (codificacao !== 'ascii') s.bytes(c.tabelaCaracteres(NUMERO_TABELA[codificacao]))

  const pecas = diagramar(doc)
  for (const p of pecas) {
    switch (p.tipo) {
      case 'linha':
        s.alinhar(p.alinhar)
        s.negrito(p.negrito)
        s.tamanho(p.tamanho)
        s.bytes(codificarTexto(p.texto, codificacao), [c.LF])
        break
      case 'codigo_barras': {
        s.alinhar(p.alinhar)
        s.negrito(false)
        s.tamanho(1)
        const dados =
          p.formato === 'EAN13'
            ? [...validarEan13(p.dados).slice(0, 12)].map((d) => d.charCodeAt(0))
            : dadosEscPosCode128(p.dados)
        s.bytes(
          c.legendaBarras(p.legenda),
          c.fonteLegenda(),
          c.alturaBarras(p.altura),
          c.larguraBarras(p.largura),
          c.imprimirBarras(p.formato === 'EAN13' ? 67 : 73, dados),
          [c.LF],
        )
        break
      }
      case 'qrcode':
        s.alinhar(p.alinhar)
        s.bytes(
          c.qrModelo(),
          c.qrModulo(p.modulo),
          c.qrCorrecao(p.correcao),
          c.qrGuardar(new TextEncoder().encode(p.dados)),
          c.qrImprimir(),
          [c.LF],
        )
        break
      case 'avanco':
        s.bytes(c.avancarLinhas(p.linhas))
        break
      case 'corte':
        s.bytes(c.cortar(p.parcial))
        break
    }
  }

  const terminaEmCorte = pecas[pecas.length - 1]?.tipo === 'corte'
  if (!terminaEmCorte && (opcoes.cortarNoFim ?? true)) {
    const avanco = opcoes.avancoAntesDoCorte ?? 2
    if (avanco > 0) s.bytes(c.avancarLinhas(avanco))
    s.bytes(c.cortar(true))
  }
  return s.resultado()
}

/** Bytes só do pulso da gaveta (para mandar sem imprimir nada). */
export function gerarPulsoGaveta(pino: 2 | 5 = 2, ligadoMs = 50): Uint8Array {
  return Uint8Array.from([...c.inicializar(), ...c.pulsoGaveta(pino, ligadoMs)])
}

/** Bytes em hexadecimal ("1b 40 …"), para log e teste. */
export function emHex(bytes: Uint8Array | number[]): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ')
}
