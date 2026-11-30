// Saída pela impressão do sistema: página HTML de 80 mm num iframe escondido e
// window.print(). Funciona no navegador e na janela do app. Não abre gaveta.
// No diálogo, escolha a térmica, papel 80 mm, margens "Nenhuma" e sem cabeçalho.

import { gerarHtml } from '../html/gerar-html'
import type { Saida } from './tipos'

/** Imprime uma página HTML pronta. Resolve quando o diálogo de impressão fecha. */
export function imprimirHtml(html: string, opcoes: { esperaMaximaMs?: number } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Sem documento para imprimir'))
      return
    }
    const quadro = document.createElement('iframe')
    quadro.setAttribute('aria-hidden', 'true')
    quadro.tabIndex = -1
    quadro.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    let terminou = false
    const encerrar = (erro?: unknown) => {
      if (terminou) return
      terminou = true
      // espera o navegador soltar o quadro antes de remover
      setTimeout(() => quadro.remove(), 500)
      if (erro) reject(erro)
      else resolve()
    }
    quadro.onload = () => {
      quadro.onload = null // um diálogo só, mesmo se o load disparar de novo
      const janela = quadro.contentWindow
      if (!janela) {
        encerrar(new Error('Não foi possível preparar a impressão'))
        return
      }
      janela.addEventListener('afterprint', () => encerrar(), { once: true })
      try {
        janela.focus()
        janela.print() // no Chrome e no WebView2 bloqueia até o diálogo fechar
        // navegadores que não bloqueiam e não avisam: solta depois de um tempo
        setTimeout(() => encerrar(), opcoes.esperaMaximaMs ?? 60_000)
      } catch (e) {
        encerrar(e)
      }
    }
    quadro.srcdoc = html
    document.body.appendChild(quadro)
  })
}

export const saidaNavegador: Saida = {
  tipo: 'navegador',
  async imprimir({ documento }) {
    await imprimirHtml(gerarHtml(documento))
  },
  // sem pulsoGaveta: o navegador não fala com a gaveta
}
