// Saída por Web Serial (Chrome e Edge): impressora em porta serial ou USB-serial
// (aparece como COM no Windows). Funciona com o driver do fabricante instalado.

import { ErroDispositivo } from '../ambiente'
import type { DestinoFisico } from '../config'
import { gerarEscPos, gerarPulsoGaveta } from '../escpos/gerar-escpos'
import { serialDoNavegador, type PortaSerial } from '../tipos-web'
import type { Saida } from './tipos'

type DestinoWebSerial = Extract<DestinoFisico, { tipo: 'webserial' }>

export function webSerialDisponivel(): boolean {
  return serialDoNavegador() !== null
}

/** Abre o seletor de portas (precisa de clique). Devolve o destino para gravar com `salvarConfig`. */
export async function parearImpressoraSerial(baud = 9600): Promise<DestinoWebSerial> {
  const serial = serialDoNavegador()
  if (!serial) throw new ErroDispositivo('sem_suporte', 'Este navegador não tem Web Serial')
  try {
    const porta = await serial.requestPort()
    const info = porta.getInfo()
    return { tipo: 'webserial', usbVendorId: info.usbVendorId, usbProductId: info.usbProductId, baud }
  } catch (e) {
    throw new ErroDispositivo('cancelado', 'Nenhuma porta escolhida', e)
  }
}

async function acharPorta(destino: DestinoWebSerial): Promise<PortaSerial> {
  const serial = serialDoNavegador()
  if (!serial) throw new ErroDispositivo('sem_suporte', 'Este navegador não tem Web Serial')
  const portas = await serial.getPorts()
  const achada =
    portas.find((p) => {
      const i = p.getInfo()
      return (
        (destino.usbVendorId === undefined || i.usbVendorId === destino.usbVendorId) &&
        (destino.usbProductId === undefined || i.usbProductId === destino.usbProductId)
      )
    }) ?? null
  if (!achada) throw new ErroDispositivo('sem_impressora', 'Porta da impressora não encontrada. Pareie de novo em Equipamentos')
  return achada
}

export async function enviarSerial(destino: DestinoWebSerial, dados: Uint8Array): Promise<void> {
  const porta = await acharPorta(destino)
  let aberta = false
  try {
    await porta.open({ baudRate: destino.baud ?? 9600 })
    aberta = true
    if (!porta.writable) throw new Error('porta sem escrita')
    const escritor = porta.writable.getWriter()
    try {
      await escritor.write(dados)
    } finally {
      escritor.releaseLock()
    }
  } catch (e) {
    throw new ErroDispositivo('impressora_nao_responde', 'A impressora serial não respondeu', e)
  } finally {
    if (aberta) await porta.close().catch(() => undefined)
  }
}

export const saidaWebSerial: Saida = {
  tipo: 'webserial',
  async imprimir({ documento, destino, config }) {
    if (destino.tipo !== 'webserial') throw new ErroDispositivo('sem_suporte', 'Destino não é Web Serial')
    await enviarSerial(destino, gerarEscPos(documento, { codificacao: config.codificacao }))
  },
  async pulsoGaveta(destino, config) {
    if (destino.tipo !== 'webserial') throw new ErroDispositivo('sem_suporte', 'Destino não é Web Serial')
    await enviarSerial(destino, gerarPulsoGaveta(config.gaveta.pino, config.gaveta.pulsoMs))
  },
}
