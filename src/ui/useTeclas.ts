import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'

/*
  Atalhos de teclado do PDV (F1–F12, Esc, Enter, letras, setas).

  - Um só ouvinte em window (fase de borbulha): um componente que trate a tecla no próprio onKeyDown
    e chame e.preventDefault() ou e.stopPropagation() tem prioridade.
  - Camadas: cada Janela, Sim/Não, senha do supervisor e folha de baixo abre uma camada nova. Só os
    atalhos da camada de cima respondem. Assim, com uma janela aberta, Esc fecha a janela e não
    dispara o Esc da tela de trás.
  - Dentro de campo de texto, só F1–F12 e Esc disparam (o operador digita na busca e aperta F3).
    Para outras teclas dentro do campo, passe { tambemEmCampo: true }.
  - Enter e Espaço em cima de um botão ou link ficam com o navegador (clicam no botão em foco).
  - O manipulador que devolve false deixa a tecla seguir para o próximo da mesma camada.
*/

export type Manipulador = (evento: KeyboardEvent) => void | boolean
/** Ex.: { F3: abrirPagamento, Esc: voltar, S: confirmar, 'Ctrl+K': buscar } */
export type MapaTeclas = Partial<Record<string, Manipulador | undefined | null | false>>

export interface OpcoesTeclas {
  /** false desliga os atalhos sem desmontar. Padrão: true. */
  ativo?: boolean
  /** Dispara também com o foco num campo de texto (letras, Enter, setas). Padrão: false. */
  tambemEmCampo?: boolean
  /** Camada explícita (uso interno das janelas). Padrão: a camada do contexto. */
  camada?: number
}

interface Registro {
  camada: number
  mapa: { current: Record<string, Manipulador> }
  opcoes: { current: OpcoesTeclas }
}

/** Camada atual do teclado. 0 = a tela. */
export const CamadaTeclas = createContext(0)

let proximaCamada = 1
const pilha: number[] = [0]
const registros: Registro[] = []
let ouvindo = false

const MODIFICADORES: Record<string, string> = {
  ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', option: 'Alt', shift: 'Shift', meta: 'Meta', cmd: 'Meta', command: 'Meta',
}
const NOMES: Record<string, string> = {
  esc: 'Esc', escape: 'Esc', enter: 'Enter', return: 'Enter', ' ': 'Space', space: 'Space', spacebar: 'Space',
  up: 'ArrowUp', arrowup: 'ArrowUp', down: 'ArrowDown', arrowdown: 'ArrowDown', left: 'ArrowLeft', arrowleft: 'ArrowLeft',
  right: 'ArrowRight', arrowright: 'ArrowRight', tab: 'Tab', del: 'Delete', delete: 'Delete', backspace: 'Backspace',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', insert: 'Insert',
}

function normalizarBase(base: string): string {
  if (base.length === 1) return base === ' ' ? 'Space' : base.toUpperCase()
  const b = base.toLowerCase()
  if (NOMES[b]) return NOMES[b]
  const f = /^f(\d{1,2})$/.exec(b)
  if (f) return `F${Number(f[1])}`
  return base.charAt(0).toUpperCase() + base.slice(1)
}

function juntar(mods: Set<string>, base: string): string {
  const ordem = ['Ctrl', 'Alt', 'Shift', 'Meta'].filter((m) => mods.has(m))
  return [...ordem, base].join('+')
}

/** 'esc' → 'Esc', 'f3' → 'F3', 's' → 'S', 'ctrl+k' → 'Ctrl+K'. */
export function normalizarTecla(nome: string): string {
  if (nome === '+' || nome === ' ') return normalizarBase(nome)
  const partes = nome.split('+').map((p) => p.trim()).filter(Boolean)
  const base = partes.pop() ?? ''
  const mods = new Set(partes.map((p) => MODIFICADORES[p.toLowerCase()] ?? p))
  return juntar(mods, normalizarBase(base))
}

/** Nome normalizado da tecla de um evento. Shift só entra junto de tecla com nome (Shift+Tab, Shift+F3). */
export function teclaDoEvento(e: KeyboardEvent): string {
  const base = normalizarBase(e.key ?? '')
  const mods = new Set<string>()
  if (e.ctrlKey) mods.add('Ctrl')
  if (e.altKey) mods.add('Alt')
  if (e.shiftKey && base.length > 1) mods.add('Shift')
  if (e.metaKey) mods.add('Meta')
  return juntar(mods, base)
}

const SEMPRE = /^((Ctrl|Alt|Shift|Meta)\+)*(F\d{1,2}|Esc)$/

function emCampoEditavel(alvo: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(alvo instanceof HTMLElement)) return false
  if (alvo.isContentEditable) return true
  const tag = alvo.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const tipo = (alvo as HTMLInputElement).type
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(tipo)
  }
  return false
}

function emBotao(alvo: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(alvo instanceof HTMLElement)) return false
  return !!alvo.closest('button, a[href], summary, [role="button"], [role="link"], [role="tab"], [role="radio"], [role="switch"], [role="option"], [role="menuitem"]')
}

function aoTeclar(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return
  const nome = teclaDoEvento(e)
  if ((nome === 'Enter' || nome === 'Space') && emBotao(e.target)) return
  const sempre = SEMPRE.test(nome)
  const campo = emCampoEditavel(e.target)
  const topo = pilha[pilha.length - 1]
  for (let i = registros.length - 1; i >= 0; i--) {
    const r = registros[i]
    if (r.camada !== topo) continue
    const op = r.opcoes.current
    if (op.ativo === false) continue
    if (campo && !sempre && !op.tambemEmCampo) continue
    const fn = r.mapa.current[nome]
    if (!fn) continue
    const resultado = fn(e)
    if (resultado === false) continue
    e.preventDefault()
    return
  }
}

function ligar() {
  if (ouvindo || typeof window === 'undefined') return
  window.addEventListener('keydown', aoTeclar)
  ouvindo = true
}

function desligarSeVazio() {
  if (!ouvindo || registros.length > 0 || typeof window === 'undefined') return
  window.removeEventListener('keydown', aoTeclar)
  ouvindo = false
}

function normalizarMapa(mapa: MapaTeclas): Record<string, Manipulador> {
  const saida: Record<string, Manipulador> = {}
  for (const [k, fn] of Object.entries(mapa)) if (fn) saida[normalizarTecla(k)] = fn
  return saida
}

/**
 * Registra atalhos enquanto o componente está montado.
 * @example useTeclas({ F3: abrirPagamento, F7: novaVenda, Esc: voltar })
 */
export function useTeclas(mapa: MapaTeclas, opcoes: OpcoesTeclas = {}): void {
  const camadaContexto = useContext(CamadaTeclas)
  const camada = opcoes.camada ?? camadaContexto
  const mapaRef = useRef<Record<string, Manipulador>>({})
  const opcoesRef = useRef<OpcoesTeclas>(opcoes)
  mapaRef.current = normalizarMapa(mapa)
  opcoesRef.current = opcoes

  useEffect(() => {
    const registro: Registro = { camada, mapa: mapaRef, opcoes: opcoesRef }
    registros.push(registro)
    ligar()
    return () => {
      const i = registros.indexOf(registro)
      if (i >= 0) registros.splice(i, 1)
      desligarSeVazio()
    }
  }, [camada])
}

/**
 * Abre uma camada nova de teclado enquanto montado (Janela, folha de baixo). Devolve o número da camada
 * para passar em <CamadaTeclas.Provider value={...}>.
 */
export function useNovaCamada(ativa = true): number {
  const [id] = useState(() => proximaCamada++)
  useLayoutEffect(() => {
    if (!ativa) return
    pilha.push(id)
    return () => {
      const i = pilha.lastIndexOf(id)
      if (i > 0) pilha.splice(i, 1)
    }
  }, [id, ativa])
  return id
}

/** Só para testes: a camada que está respondendo agora. */
export function camadaDoTopo(): number {
  return pilha[pilha.length - 1]
}
