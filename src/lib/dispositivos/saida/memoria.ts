// Saída em memória: guarda o que seria impresso. Para testes e para a
// pré-visualização em telas que querem mostrar os bytes.

import type { DestinoFisico } from '../config'
import { gerarEscPos } from '../escpos/gerar-escpos'
import type { Saida, TrabalhoImpressao } from './tipos'

export interface SaidaMemoria extends Saida {
  readonly trabalhos: Array<TrabalhoImpressao & { bytes: Uint8Array }>
  readonly pulsos: DestinoFisico[]
  limpar(): void
}

export function criarSaidaMemoria(opcoes: { semGaveta?: boolean } = {}): SaidaMemoria {
  const trabalhos: SaidaMemoria['trabalhos'] = []
  const pulsos: DestinoFisico[] = []
  const saida: SaidaMemoria = {
    tipo: 'memoria',
    trabalhos,
    pulsos,
    async imprimir(t) {
      trabalhos.push({ ...t, bytes: gerarEscPos(t.documento, { codificacao: t.config.codificacao }) })
    },
    limpar() {
      trabalhos.length = 0
      pulsos.length = 0
    },
  }
  if (!opcoes.semGaveta) {
    saida.pulsoGaveta = async (destino) => {
      pulsos.push(destino)
    }
  }
  return saida
}
