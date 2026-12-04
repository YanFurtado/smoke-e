// N03 · "Enviar XML": o XML da nota vai ao cliente pelo compartilhamento do aparelho (celular e tablet abrem a folha de compartilhar com
// WhatsApp, e-mail e os outros). Onde o navegador não compartilha arquivo, o XML é baixado e quem atende envia por onde preferir.
// Não há envio de e-mail pelo servidor nesta fase (ver o relatório): isto não promete entrega, só entrega o arquivo ao operador.

export type ResultadoEnvio = { como: 'compartilhado' } | { como: 'baixado'; arquivo: string } | { como: 'cancelado' }

export const nomeDoXml = (chave: string) => `${chave}-nfce.xml`

export async function enviarXml(xmlTexto: string, chave: string, titulo: string): Promise<ResultadoEnvio> {
  const nome = nomeDoXml(chave)
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (typeof File !== 'undefined' && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    const arquivo = new File([xmlTexto], nome, { type: 'application/xml' })
    if (nav.canShare({ files: [arquivo] })) {
      try {
        await nav.share({ files: [arquivo], title: titulo })
        return { como: 'compartilhado' }
      } catch (e) {
        // o operador fechou a folha de compartilhar: não é erro
        if (e instanceof DOMException && e.name === 'AbortError') return { como: 'cancelado' }
        throw e
      }
    }
  }
  const url = URL.createObjectURL(new Blob([xmlTexto], { type: 'application/xml' }))
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = nome
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return { como: 'baixado', arquivo: nome }
}
