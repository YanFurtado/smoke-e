// Teclas no app instalado.
//
// No app (WebView2 no Windows) não existe tela cheia no F11: a tecla chega à
// página e o caixa abre o menu. Mas o WebView2 ainda tem atalhos de navegador
// que batem com as teclas do caixa: F3 (localizar), F5 (recarregar), F7
// (navegação por cursor), Ctrl+P, Ctrl+F, Ctrl+R. Esta função cancela a ação
// padrão dessas teclas sem impedir que a página as receba.
//
// O cancelamento roda por último, depois dos atalhos da tela (useTeclas):
// quem trata a tecla vê `defaultPrevented === false`.

import { ehAppInstalado } from './ambiente'

const TECLAS_F = new Set(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'])
const COM_CTRL = new Set(['p', 'f', 'r', 'g', 'j', 'h', 'u', 's', 'o', 'n', 't', 'w', '+', '-', '=', '0'])

export function ehAtalhoDoNavegador(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  if (TECLAS_F.has(e.key)) return true
  if ((e.ctrlKey || e.metaKey) && COM_CTRL.has(e.key.toLowerCase())) return true
  if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home')) return true // voltar/avançar
  return false
}

/**
 * Cancela os atalhos do WebView. Por padrão só age no app instalado (no
 * navegador o F11 continua sendo tela cheia; use o botão ☰). Devolve a função
 * que desliga.
 */
export function bloquearAtalhosDoNavegador(opcoes: { janela?: Window; tambemNoNavegador?: boolean } = {}): () => void {
  const janela = opcoes.janela ?? (typeof window !== 'undefined' ? window : undefined)
  if (!janela) return () => undefined
  if (!opcoes.tambemNoNavegador && !ehAppInstalado()) return () => undefined
  // Na captura, agenda um ouvinte de bolha na própria janela. Ouvinte criado
  // durante o despacho entra no fim da lista da fase de bolha: roda depois de
  // todos os atalhos da tela, que veem a tecla sem `defaultPrevented`.
  const naCaptura = (e: KeyboardEvent) => {
    if (!ehAtalhoDoNavegador(e)) return
    const noFim = (ev: Event) => {
      if (ev === e) ev.preventDefault()
    }
    janela.addEventListener('keydown', noFim, { once: true })
    // se alguém parou a propagação, o ouvinte não roda: sai da lista assim mesmo
    setTimeout(() => janela.removeEventListener('keydown', noFim), 0)
  }
  janela.addEventListener('keydown', naCaptura, true)
  return () => janela.removeEventListener('keydown', naCaptura, true)
}
