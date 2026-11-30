// Baixar o arquivo gerado (PDF, Excel). No app instalado (Tauri) o pdv-dispositivos pode trocar
// esta função por uma que abre o "Salvar como"; o resto do motor não muda.

import type { FiltrosRelatorio } from './tipos'

export const TIPOS_ARQUIVO = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

export function nomeDoArquivo(idRelatorio: string, f: FiltrosRelatorio, extensao: 'pdf' | 'xlsx'): string {
  const periodo = f.inicio === f.fim ? f.inicio : `${f.inicio}_a_${f.fim}`
  return `${idRelatorio}_${periodo}.${extensao}`
}

export function baixarArquivo(bytes: Uint8Array, nome: string, tipo: string): void {
  const copia = new Uint8Array(bytes.length)
  copia.set(bytes)
  const blob = new Blob([copia.buffer], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
