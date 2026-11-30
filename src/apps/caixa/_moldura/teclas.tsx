// Teclas do caixa: um só ouvinte de teclado para o app inteiro.
//
// Camadas, de baixo para cima:
//   1. Tela   — useTeclasDaTela(): F1…F12 e Esc da tela aberta. As que têm rótulo aparecem no rodapé.
//   2. Janela — useCamadaDeTeclas(): cada janela empilha a sua. Janela modal (padrão) segura tudo:
//               com ela aberta, as teclas da tela não disparam. Não modal (ex.: lista da busca) só
//               pega as teclas que declarou e deixa o resto descer.
// A tecla vai para a camada de cima que a declarou. Esc sem dono fora da Venda volta para a Venda.
//
// F1 a F11 nunca chegam ao navegador dentro do caixa (F1 ajuda, F3 localizar, F5 recarregar, F6
// barra de endereço, F7 cursor, F10 menu). F2, F4 e F5 não fazem nada na venda: ninguém declara.
// F12 só é bloqueada se a tela declarar (fica livre para as ferramentas do navegador).
// No navegador o F11 pode abrir a tela cheia antes de chegar aqui; por isso existe o botão ☰.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

/** Valor de KeyboardEvent.key: 'F1'…'F12', 'Escape', 'Enter', 'Tab', ou uma letra ('s', 'n'). */
export type NomeTecla = string

export interface TeclaDaTela {
  tecla: NomeTecla
  /** Texto no rodapé ("Cliente", "Pagamento"). Sem rótulo, a tecla funciona mas não aparece. */
  rotulo?: string
  acao: () => void
  /** Aparece apagada no rodapé e não dispara. */
  desativada?: boolean
}

/** Tecla como aparece no rodapé. */
export interface TeclaNoRodape {
  tecla: NomeTecla
  rotulo: string
  desativada: boolean
}

export type MapaDeTeclas = Partial<Record<NomeTecla, (e: KeyboardEvent) => void>>

interface EntradaTela {
  id: number
  ler: () => TeclaDaTela[]
  forma: TeclaNoRodape[]
}

interface Camada {
  id: number
  ler: () => MapaDeTeclas
  modal: boolean
}

const TECLA_F = /^F([1-9]|1[0-2])$/

/** Letras viram minúsculas ('S' e 's' são a mesma tecla); o resto fica como o navegador manda. */
export function normalizarTecla(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key === 'Esc' ? 'Escape' : key
}

export class RegistroDeTeclas {
  private telas: EntradaTela[] = []
  private camadas: Camada[] = []
  private ouvintes = new Set<() => void>()
  private seq = 0
  private rodapeAtual: TeclaNoRodape[] = []

  /** Chamado quando Esc não tem dono em nenhuma camada. */
  escSemDono: (() => boolean) | null = null

  registrarTela(ler: () => TeclaDaTela[]): number {
    const id = ++this.seq
    this.telas.push({ id, ler, forma: [] })
    return id
  }

  atualizarForma(id: number, forma: TeclaNoRodape[]) {
    const e = this.telas.find((t) => t.id === id)
    if (!e) return
    e.forma = forma
    this.recalcularRodape()
  }

  removerTela(id: number) {
    this.telas = this.telas.filter((t) => t.id !== id)
    this.recalcularRodape()
  }

  empilharCamada(ler: () => MapaDeTeclas, modal: boolean): number {
    const id = ++this.seq
    this.camadas.push({ id, ler, modal })
    return id
  }

  removerCamada(id: number) {
    this.camadas = this.camadas.filter((c) => c.id !== id)
  }

  temJanelaModal(): boolean {
    return this.camadas.some((c) => c.modal)
  }

  assinar = (fn: () => void) => {
    this.ouvintes.add(fn)
    return () => this.ouvintes.delete(fn)
  }

  rodape = (): TeclaNoRodape[] => this.rodapeAtual

  private recalcularRodape() {
    const porTecla = new Map<string, TeclaNoRodape>()
    for (const t of this.telas) for (const f of t.forma) porTecla.set(f.tecla, f)
    this.rodapeAtual = [...porTecla.values()]
    this.ouvintes.forEach((fn) => fn())
  }

  /** Declaração da tela para a tecla (a última tela registrada ganha). */
  private daTela(tecla: string): TeclaDaTela | undefined {
    for (let i = this.telas.length - 1; i >= 0; i--) {
      const d = this.telas[i].ler().find((t) => normalizarTecla(t.tecla) === tecla)
      if (d) return d
    }
    return undefined
  }

  /** Clique ou toque numa tecla do rodapé: mesmo efeito da tecla, se nenhuma janela estiver aberta. */
  acionar(tecla: NomeTecla): boolean {
    if (this.temJanelaModal()) return false
    const d = this.daTela(normalizarTecla(tecla))
    if (!d || d.desativada) return false
    d.acao()
    return true
  }

  /** Ouvinte único de teclado (fase de captura na window). Devolve true se a tecla foi tratada. */
  tratar(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return false
    const tecla = normalizarTecla(e.key)
    const ehF = TECLA_F.test(tecla)
    if (ehF && tecla !== 'F12') e.preventDefault()

    const consumir = (fn?: () => void) => {
      e.preventDefault()
      e.stopPropagation()
      // Tecla segurada não repete a ação (F7 segurado não abre quatro vendas).
      if (fn && !e.repeat) fn()
      return true
    }

    for (let i = this.camadas.length - 1; i >= 0; i--) {
      const c = this.camadas[i]
      const fn = c.ler()[tecla]
      if (fn) return consumir(() => fn(e))
      if (c.modal) return ehF ? consumir() : false
    }

    // Janela de fora deste registro (ex.: componente de outra biblioteca) cuida das próprias teclas.
    if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]')) return false

    const d = this.daTela(tecla)
    if (d) return consumir(d.desativada ? undefined : d.acao)

    if (tecla === 'Escape' && !e.repeat && this.escSemDono?.()) return consumir()
    return false
  }
}

const TeclasContext = createContext<RegistroDeTeclas | null>(null)

function useRegistro(): RegistroDeTeclas {
  const r = useContext(TeclasContext)
  if (!r) throw new Error('Use as teclas do caixa dentro da moldura do caixa (ProvedorTeclas).')
  return r
}

export function ProvedorTeclas({ children, escSemDono }: { children: ReactNode; escSemDono?: () => boolean }) {
  const registro = useMemo(() => new RegistroDeTeclas(), [])
  registro.escSemDono = escSemDono ?? null

  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => void registro.tratar(e)
    window.addEventListener('keydown', ouvir, true)
    return () => window.removeEventListener('keydown', ouvir, true)
  }, [registro])

  return <TeclasContext.Provider value={registro}>{children}</TeclasContext.Provider>
}

/**
 * A tela declara as suas teclas. As que têm `rotulo` aparecem no rodapé, na ordem declarada.
 *
 *   useTeclasDaTela([
 *     { tecla: 'F1', rotulo: 'Cliente', acao: abrirCliente },
 *     { tecla: 'F9', acao: abrirObservacao },          // funciona, mas não aparece no rodapé
 *   ])
 *
 * As funções podem mudar a cada render (lidas na hora da tecla); o rodapé só atualiza
 * quando muda tecla, rótulo ou desativada.
 */
export function useTeclasDaTela(teclas: TeclaDaTela[]) {
  const registro = useRegistro()
  const atual = useRef(teclas)
  atual.current = teclas
  const id = useRef<number | null>(null)

  useLayoutEffect(() => {
    const novo = registro.registrarTela(() => atual.current)
    id.current = novo
    return () => {
      registro.removerTela(novo)
      id.current = null
    }
  }, [registro])

  const forma = teclas
    .filter((t) => t.rotulo)
    .map((t) => ({ tecla: t.tecla, rotulo: t.rotulo as string, desativada: !!t.desativada }))
  const chave = JSON.stringify(forma)
  useLayoutEffect(() => {
    if (id.current != null) registro.atualizarForma(id.current, JSON.parse(chave) as TeclaNoRodape[])
  }, [registro, chave])
}

/**
 * Empilha uma camada de teclas enquanto `ativa` (padrão true). Para janelas:
 *
 *   useCamadaDeTeclas({ Escape: fechar })                         // modal: segura F1…F11 da tela
 *   useCamadaDeTeclas({ Escape: fecharLista }, { modal: false })  // só pega o Esc
 *
 * A janela aberta por último fica por cima.
 */
export function useCamadaDeTeclas(teclas: MapaDeTeclas, opcoes: { ativa?: boolean; modal?: boolean } = {}) {
  const { ativa = true, modal = true } = opcoes
  const registro = useRegistro()
  const atual = useRef(teclas)
  atual.current = teclas

  useLayoutEffect(() => {
    if (!ativa) return
    const normal = () => {
      const m: MapaDeTeclas = {}
      for (const [k, fn] of Object.entries(atual.current)) m[normalizarTecla(k)] = fn
      return m
    }
    const id = registro.empilharCamada(normal, modal)
    return () => registro.removerCamada(id)
  }, [registro, ativa, modal])
}

/** Teclas do rodapé (para o componente Rodapé da moldura). */
export function useTeclasDoRodape(): { teclas: TeclaNoRodape[]; acionar: (tecla: NomeTecla) => void } {
  const registro = useRegistro()
  const teclas = useSyncExternalStore(registro.assinar, registro.rodape, registro.rodape)
  const acionar = useCallback((tecla: NomeTecla) => void registro.acionar(tecla), [registro])
  return { teclas, acionar }
}
