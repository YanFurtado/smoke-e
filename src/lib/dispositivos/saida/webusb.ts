// Saída por WebUSB (Chrome e Edge): bytes ESC/POS direto na impressora USB.
//
// Limite no Windows: com o driver do fabricante instalado, o Windows segura a
// impressora e o navegador não consegue abrir (precisa do driver WinUSB). Por
// isso, no Windows, o caminho certo é o app instalado; WebUSB serve para teste
// em outro sistema ou em impressora sem driver.

import { ErroDispositivo } from '../ambiente'
import type { DestinoFisico } from '../config'
import { gerarEscPos, gerarPulsoGaveta } from '../escpos/gerar-escpos'
import { usbDoNavegador, type UsbDevice } from '../tipos-web'
import type { Saida } from './tipos'

const CLASSE_IMPRESSORA = 7
const PEDACO = 4096

export function webUsbDisponivel(): boolean {
  return usbDoNavegador() !== null
}

/**
 * Abre o seletor do navegador para escolher a impressora. Precisa de um clique
 * (gesto do usuário). Devolve o destino para gravar com `salvarConfig`.
 */
export async function parearImpressoraUsb(): Promise<Extract<DestinoFisico, { tipo: 'webusb' }>> {
  const usb = usbDoNavegador()
  if (!usb) throw new ErroDispositivo('sem_suporte', 'Este navegador não tem WebUSB')
  try {
    const d = await usb.requestDevice({ filters: [{ classCode: CLASSE_IMPRESSORA }] })
    return { tipo: 'webusb', vendorId: d.vendorId, productId: d.productId, ...(d.serialNumber ? { serial: d.serialNumber } : {}) }
  } catch (e) {
    throw new ErroDispositivo('cancelado', 'Nenhuma impressora escolhida', e)
  }
}

async function acharDispositivo(destino: Extract<DestinoFisico, { tipo: 'webusb' }>): Promise<UsbDevice> {
  const usb = usbDoNavegador()
  if (!usb) throw new ErroDispositivo('sem_suporte', 'Este navegador não tem WebUSB')
  const lista = await usb.getDevices()
  const achado = lista.find(
    (d) =>
      d.vendorId === destino.vendorId &&
      d.productId === destino.productId &&
      (!destino.serial || d.serialNumber === destino.serial),
  )
  if (!achado) throw new ErroDispositivo('sem_impressora', 'Impressora USB não encontrada. Pareie de novo em Equipamentos')
  return achado
}

/** Escolhe a interface: a de classe impressora, ou a primeira com saída em bloco. */
function acharSaida(d: UsbDevice): { interfaceNumber: number; endpoint: number } {
  const interfaces = d.configuration?.interfaces ?? []
  const ordenadas = [
    ...interfaces.filter((i) => i.alternates.some((a) => a.interfaceClass === CLASSE_IMPRESSORA)),
    ...interfaces,
  ]
  for (const i of ordenadas) {
    for (const a of i.alternates) {
      const ep = a.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk')
      if (ep) return { interfaceNumber: i.interfaceNumber, endpoint: ep.endpointNumber }
    }
  }
  throw new ErroDispositivo('sem_suporte', 'A impressora USB não tem saída de dados')
}

export async function enviarUsb(destino: Extract<DestinoFisico, { tipo: 'webusb' }>, dados: Uint8Array): Promise<void> {
  const d = await acharDispositivo(destino)
  let interfaceNumber: number | null = null
  try {
    if (!d.opened) await d.open()
    if (!d.configuration) await d.selectConfiguration(1)
    const saida = acharSaida(d)
    interfaceNumber = saida.interfaceNumber
    await d.claimInterface(interfaceNumber)
    for (let i = 0; i < dados.length; i += PEDACO) {
      const r = await d.transferOut(saida.endpoint, dados.slice(i, i + PEDACO))
      if (r.status !== 'ok') throw new Error(`transferência: ${r.status}`)
    }
  } catch (e) {
    if (e instanceof ErroDispositivo) throw e
    throw new ErroDispositivo('impressora_nao_responde', 'A impressora USB não respondeu', e)
  } finally {
    if (interfaceNumber !== null) await d.releaseInterface(interfaceNumber).catch(() => undefined)
    await d.close().catch(() => undefined)
  }
}

export const saidaWebUsb: Saida = {
  tipo: 'webusb',
  async imprimir({ documento, destino, config }) {
    if (destino.tipo !== 'webusb') throw new ErroDispositivo('sem_suporte', 'Destino não é WebUSB')
    await enviarUsb(destino, gerarEscPos(documento, { codificacao: config.codificacao }))
  },
  async pulsoGaveta(destino, config) {
    if (destino.tipo !== 'webusb') throw new ErroDispositivo('sem_suporte', 'Destino não é WebUSB')
    await enviarUsb(destino, gerarPulsoGaveta(config.gaveta.pino, config.gaveta.pulsoMs))
  },
}
