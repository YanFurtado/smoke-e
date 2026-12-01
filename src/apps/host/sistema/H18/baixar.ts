// Entrega o arquivo da cópia de segurança ao navegador (download).
import type { ArquivoBackup } from './fonte'

export function baixarArquivo(a: ArquivoBackup): void {
  const copia = new Uint8Array(a.dados.length)
  copia.set(a.dados)
  const url = URL.createObjectURL(new Blob([copia.buffer], { type: a.tipo }))
  const link = document.createElement('a')
  link.href = url
  link.download = a.nome
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
