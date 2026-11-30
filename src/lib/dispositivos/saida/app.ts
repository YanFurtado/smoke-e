// Saída pelo app instalado (Tauri): bytes ESC/POS para a fila do Windows (RAW),
// rede (porta 9100) ou porta serial. Comandos em desktop/src-tauri/src/impressora.rs.

import { ErroDispositivo, invocarApp } from '../ambiente'
import type { DestinoFisico } from '../config'
import { gerarEscPos } from '../escpos/gerar-escpos'
import type { Saida } from './tipos'

/** Destinos que só o app instalado alcança. */
export function destinoDoApp(d: DestinoFisico): d is Extract<DestinoFisico, { tipo: 'windows' | 'rede' | 'serial' }> {
  return d.tipo === 'windows' || d.tipo === 'rede' || d.tipo === 'serial'
}

export const saidaApp: Saida = {
  tipo: 'app',

  async imprimir({ documento, destino, config }) {
    if (!destinoDoApp(destino)) throw new ErroDispositivo('sem_suporte', `O app não imprime em "${destino.tipo}"`)
    const dados = gerarEscPos(documento, { codificacao: config.codificacao })
    await invocarApp('imprimir_escpos', { destino, dados: Array.from(dados), titulo: documento.titulo })
  },

  async pulsoGaveta(destino, config) {
    if (!destinoDoApp(destino)) throw new ErroDispositivo('sem_suporte', `O app não abre gaveta em "${destino.tipo}"`)
    await invocarApp('abrir_gaveta', { destino, pino: config.gaveta.pino, pulsoMs: config.gaveta.pulsoMs })
  },
}

/** Impressoras instaladas no Windows (para a tela de Equipamentos). Vazio fora do app. */
export async function listarImpressorasDoWindows(): Promise<string[]> {
  try {
    return await invocarApp<string[]>('listar_impressoras')
  } catch {
    return []
  }
}
