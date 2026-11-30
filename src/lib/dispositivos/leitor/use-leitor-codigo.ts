// Hook do leitor de código de barras USB. Escuta a página toda, na fase de
// captura (chega antes do Enter da barra de busca e do submit de formulário).
//
// Quando a rajada caiu dentro de um campo de texto, o que o leitor "digitou"
// sai do campo: o código não é busca, é item lido. Se o campo estava com o
// texto selecionado (Esc depois de uma mensagem de erro), o bipe substitui a
// seleção e o campo fica vazio; se havia "2*" digitado antes do bipe, ele volta
// em `restoNoCampo` para a tela aplicar a quantidade.

import { useEffect, useRef } from 'react'
import { DetectorLeitor, type OpcoesDetector } from './detector'

export type CampoTexto = HTMLInputElement | HTMLTextAreaElement

export interface LeituraCodigo {
  codigo: string
  /** Campo onde a rajada caiu, se o foco estava num campo de texto. */
  campo: CampoTexto | null
  /** O que ficou no campo depois de tirar o código (ex.: "2*"). Vazio fora de campo. */
  restoNoCampo: string
}

export interface OpcoesLeitor extends OpcoesDetector {
  /** Liga e desliga sem desmontar (ex.: desligado com uma janela aberta). Padrão true. */
  ativo?: boolean
  /** Tira do campo o que o leitor digitou. Padrão true. */
  limparCampo?: boolean
  /** Devolva true para não interceptar a leitura neste alvo (o campo cuida do Enter). */
  ignorar?: (alvo: Element | null) => boolean
  /** Relógio em ms (teste). Padrão performance.now. */
  relogio?: () => number
}

function ehCampoTexto(el: Element | null): el is CampoTexto {
  if (!el) return false
  if (el.tagName === 'TEXTAREA') return true
  if (el.tagName !== 'INPUT') return false
  const tipo = (el as HTMLInputElement).type
  return ['text', 'search', 'tel', 'number', 'email', 'url', ''].includes(tipo)
}

/** Troca o valor de um campo controlado pelo React e avisa o React. */
export function definirValorCampo(campo: CampoTexto, valor: string) {
  const proto = campo.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLTextAreaElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(campo, valor)
  else campo.value = valor
  campo.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Foco no campo com o texto todo selecionado. Use depois de uma mensagem de
 * erro (Esc): a próxima leitura do código de barras substitui o que estava escrito.
 */
export function focarComTextoSelecionado(campo: CampoTexto | null | undefined) {
  if (!campo) return
  campo.focus()
  campo.select()
}

/** Versão sem React: liga o leitor numa janela e devolve a função que desliga. */
export function instalarLeitor(
  janela: Window,
  aoLer: (leitura: LeituraCodigo) => void,
  opcoes: Omit<OpcoesLeitor, 'ativo'> = {},
): () => void {
  const detector = new DetectorLeitor(opcoes)
  const relogio = opcoes.relogio ?? (() => performance.now())
  const limparCampo = opcoes.limparCampo ?? true

  const teclou = (e: KeyboardEvent) => {
    if (e.isComposing) return
    const codigo = detector.tecla(e.key, relogio(), e.ctrlKey || e.altKey || e.metaKey)
    if (codigo === null) return

    const alvo = janela.document.activeElement
    if (opcoes.ignorar?.(alvo)) return

    let campo: CampoTexto | null = null
    let restoNoCampo = ''
    if (ehCampoTexto(alvo)) {
      campo = alvo
      if (alvo.value.endsWith(codigo)) {
        restoNoCampo = alvo.value.slice(0, -codigo.length)
        if (limparCampo) definirValorCampo(alvo, restoNoCampo)
      } else {
        restoNoCampo = alvo.value
      }
    }
    e.preventDefault()
    e.stopPropagation()
    aoLer({ codigo, campo, restoNoCampo })
  }

  janela.addEventListener('keydown', teclou, true)
  return () => janela.removeEventListener('keydown', teclou, true)
}

/**
 * Chama `aoLer` a cada leitura do leitor USB.
 *
 * ```tsx
 * useLeitorCodigo(({ codigo, restoNoCampo }) => lancarPorCodigo(codigo, restoNoCampo), { ativo: !janelaAberta })
 * ```
 */
export function useLeitorCodigo(aoLer: (leitura: LeituraCodigo) => void, opcoes: OpcoesLeitor = {}) {
  const aoLerRef = useRef(aoLer)
  aoLerRef.current = aoLer
  const opcoesRef = useRef(opcoes)
  opcoesRef.current = opcoes
  const ativo = opcoes.ativo ?? true
  const { intervaloMaxMs, tamanhoMin, limparCampo } = opcoes
  const terminadores = opcoes.terminadores?.join('|')

  useEffect(() => {
    if (!ativo || typeof window === 'undefined') return
    return instalarLeitor(window, (l) => aoLerRef.current(l), {
      intervaloMaxMs,
      tamanhoMin,
      limparCampo,
      terminadores: terminadores?.split('|'),
      ignorar: (alvo) => opcoesRef.current.ignorar?.(alvo) ?? false,
      relogio: () => (opcoesRef.current.relogio ?? (() => performance.now()))(),
    })
  }, [ativo, intervaloMaxMs, tamanhoMin, limparCampo, terminadores])
}
