import { afterEach, describe, expect, it, vi } from 'vitest'
import { bloquearAtalhosDoNavegador, ehAtalhoDoNavegador } from './teclas-app'

afterEach(() => {
  delete window.__TAURI__
})

function tecla(key: string, extra: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })
  document.body.dispatchEvent(e)
  return e
}

describe('DV-01 · teclas no app instalado', () => {
  it('reconhece os atalhos do navegador que batem com o caixa', () => {
    for (const f of ['F1', 'F3', 'F5', 'F7', 'F11', 'F12']) expect(ehAtalhoDoNavegador({ key: f, ctrlKey: false, metaKey: false, altKey: false })).toBe(true)
    expect(ehAtalhoDoNavegador({ key: 'p', ctrlKey: true, metaKey: false, altKey: false })).toBe(true)
    expect(ehAtalhoDoNavegador({ key: 'c', ctrlKey: true, metaKey: false, altKey: false })).toBe(false) // copiar continua
    expect(ehAtalhoDoNavegador({ key: 'a', ctrlKey: false, metaKey: false, altKey: false })).toBe(false)
  })

  it('no app: F11 chega à tela (o menu abre) e a ação do WebView é cancelada', () => {
    window.__TAURI__ = { core: { invoke: vi.fn() } }
    const desligar = bloquearAtalhosDoNavegador()
    const menu = vi.fn()
    const atalhosDaTela = (e: KeyboardEvent) => {
      if (e.key === 'F11' && !e.defaultPrevented) menu()
    }
    window.addEventListener('keydown', atalhosDaTela)
    try {
      const e = tecla('F11')
      expect(menu).toHaveBeenCalledTimes(1) // a tela recebeu o F11 sem defaultPrevented
      expect(e.defaultPrevented).toBe(true) // e não vira tela cheia nem outra ação do WebView
      expect(tecla('F5').defaultPrevented).toBe(true)
      expect(tecla('x').defaultPrevented).toBe(false)
    } finally {
      window.removeEventListener('keydown', atalhosDaTela)
      desligar()
    }
  })

  it('no navegador não faz nada (lá o F11 é tela cheia; use o botão ☰)', () => {
    const desligar = bloquearAtalhosDoNavegador()
    expect(tecla('F11').defaultPrevented).toBe(false)
    desligar()
  })
})
