// Tipos mínimos de WebUSB e Web Serial (o lib DOM do TypeScript não traz).
// Só o que a camada de saída usa.

export interface UsbEndpoint {
  endpointNumber: number
  direction: 'in' | 'out'
  type: 'bulk' | 'interrupt' | 'isochronous'
}
export interface UsbAlternate {
  interfaceClass: number
  endpoints: UsbEndpoint[]
}
export interface UsbInterface {
  interfaceNumber: number
  alternates: UsbAlternate[]
}
export interface UsbConfiguration {
  configurationValue: number
  interfaces: UsbInterface[]
}
export interface UsbDevice {
  vendorId: number
  productId: number
  productName?: string
  serialNumber?: string
  opened: boolean
  configuration: UsbConfiguration | null
  open(): Promise<void>
  close(): Promise<void>
  selectConfiguration(valor: number): Promise<void>
  claimInterface(numero: number): Promise<void>
  releaseInterface(numero: number): Promise<void>
  transferOut(endpoint: number, dados: BufferSource): Promise<{ status: 'ok' | 'stall' | 'babble'; bytesWritten: number }>
}
export interface Usb {
  getDevices(): Promise<UsbDevice[]>
  requestDevice(opcoes: { filters: Array<{ vendorId?: number; productId?: number; classCode?: number }> }): Promise<UsbDevice>
}

export interface PortaSerial {
  getInfo(): { usbVendorId?: number; usbProductId?: number }
  open(opcoes: { baudRate: number }): Promise<void>
  close(): Promise<void>
  writable: WritableStream<Uint8Array> | null
}
export interface Serial {
  getPorts(): Promise<PortaSerial[]>
  requestPort(opcoes?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<PortaSerial>
}

export function usbDoNavegador(): Usb | null {
  if (typeof navigator === 'undefined') return null
  return ((navigator as unknown as { usb?: Usb }).usb ?? null) || null
}

export function serialDoNavegador(): Serial | null {
  if (typeof navigator === 'undefined') return null
  return ((navigator as unknown as { serial?: Serial }).serial ?? null) || null
}
