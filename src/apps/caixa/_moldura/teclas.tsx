// Teclas do caixa, por cima do useTeclas de src/ui (camadas: Janela, SimNao e folha de baixo seguram
// as teclas da tela enquanto abertas).
//
// O que a moldura acrescenta:
//   - useTeclasDaTela(): a tela declara as suas teclas uma vez; as que têm rótulo vão para o rodapé
//     (clique ou toque no rodapé faz o mesmo que a tecla). Tecla segurada não repete a ação.
//   - Guarda: F1 a F11 nunca chegam ao navegador dentro do caixa (F1 ajuda, F3 localizar, F5 recarregar,
//     F6 barra de endereço, F7 cursor, F10 menu), mesmo sem dono e com janela aberta. F2, F4 e F5 não
//     fazem nada na venda: ninguém declara. No navegador o F11 pode abrir a tela cheia antes de chegar
//     aqui; por isso existe o botão ☰ ao lado da busca.
//   - Esc sem dono (nenhuma janela nem tela tratou) fora da Venda volta para a Venda.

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
import { normalizarTecla, useTeclas, type MapaTeclas } from '@/ui'

export interface TeclaDaTela {
  /** 'F1'…'F12' ou 'Esc'. */
  tecla: string
  /** Texto no rodapé ("Cliente", "Pagamento"). Sem rótulo, a tecla funciona mas não aparece no rodapé. */
  rotulo?: string
  acao: () => void
  /** Aparece apagada no rodapé e não dispara. */
  desativada?: boolean
}

export interface TeclaNoRodape {
  tecla: string
  rotulo: string
  desativada: boolean
}

const TECLA_F_DO_NAVEGADOR = /^F([1-9]|1[01])$/

/** Rodapé da tela aberta: guarda o que cada tela declarou e avisa o rodapé quando muda. */
export class RodapeDoCaixa {
  private telas: { id: number; forma: TeclaNoRodape[]; ler: () => TeclaDaTela[] }[] = []
  private ouvintes = new Set<() => void>()
  private atual: TeclaNoRodape[] = []
  private seq = 0

  registrar(ler: () => TeclaDaTela[]): number {
    const id = ++this.seq
    this.telas.push({ id, forma: [], ler })
    return id
  }

  atualizar(id: number, forma: TeclaNoRodape[]) {
    const t = this.telas.find((x) => x.id === id)
    if (!t) return
    t.forma = forma
    this.recalcular()
  }

  remover(id: number) {
    this.telas = this.telas.filter((x) => x.id !== id)
    this.recalcular()
  }

  /** Clique ou toque numa tecla do rodapé. */
  acionar(tecla: string) {
    const nome = normalizarTecla(tecla)
    for (let i = this.telas.length - 1; i >= 0; i--) {
      const d = this.telas[i].ler().find((t) => normalizarTecla(t.tecla) === nome)
      if (d) {
        if (!d.desativada) d.acao()
        return
      }
    }
  }

  assinar = (fn: () => void) => {
    this.ouvintes.add(fn)
    return () => {
      this.ouvintes.delete(fn)
    }
  }

  teclas = () => this.atual

  private recalcular() {
    const porTecla = new Map<string, TeclaNoRodape>()
    for (const t of this.telas) for (const f of t.forma) porTecla.set(normalizarTecla(f.tecla), f)
    this.atual = [...porTecla.values()]
    this.ouvintes.forEach((fn) => fn())
  }
}

const RodapeContext = createContext<RodapeDoCaixa | null>(null)

export function ProvedorRodape({ children }: { children: ReactNode }) {
  const rodape = useMemo(() => new RodapeDoCaixa(), [])
  return <RodapeContext.Provider value={rodape}>{children}</RodapeContext.Provider>
}

/**
 * A tela declara as suas teclas. As que têm `rotulo` aparecem no rodapé, na ordem declarada.
 *
 *   useTeclasDaTela([
 *     { tecla: 'F1', rotulo: 'Cliente', acao: abrirCliente },
 *     { tecla: 'F9', acao: abrirObservacao },          // funciona, mas não aparece no rodapé
 *   ])
 *
 * As funções podem mudar a cada render (são lidas na hora da tecla). Fora da moldura (ex.: renderTela
 * nos testes) as teclas funcionam e só não há rodapé.
 */
export function useTeclasDaTela(teclas: TeclaDaTela[]) {
  const rodape = useContext(RodapeContext)
  const atual = useRef(teclas)
  atual.current = teclas

  const mapa: MapaTeclas = {}
  for (const t of teclas) {
    mapa[t.tecla] = (e: KeyboardEvent) => {
      // devolve undefined: o useTeclas dá preventDefault mesmo desativada ou segurada
      if (e.repeat) return
      const d = atual.current.find((x) => x.tecla === t.tecla)
      if (d && !d.desativada) d.acao()
    }
  }
  useTeclas(mapa)

  const id = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (!rodape) return
    const novo = rodape.registrar(() => atual.current)
    id.current = novo
    return () => {
      rodape.remover(novo)
      id.current = null
    }
  }, [rodape])

  const chave = JSON.stringify(
    teclas.filter((t) => t.rotulo).map((t) => ({ tecla: t.tecla, rotulo: t.rotulo, desativada: !!t.desativada })),
  )
  useLayoutEffect(() => {
    if (rodape && id.current != null) rodape.atualizar(id.current, JSON.parse(chave) as TeclaNoRodape[])
  }, [rodape, chave])
}

/** Teclas do rodapé e a ação de cada uma (para o RodapeTeclas da moldura). */
export function useTeclasDoRodape(): { teclas: TeclaNoRodape[]; acionar: (tecla: string) => void } {
  const rodape = useContext(RodapeContext)
  if (!rodape) throw new Error('useTeclasDoRodape só funciona dentro da moldura do caixa.')
  const teclas = useSyncExternalStore(rodape.assinar, rodape.teclas, rodape.teclas)
  const acionar = useCallback((tecla: string) => rodape.acionar(tecla), [rodape])
  return { teclas, acionar }
}

/**
 * Guarda das teclas do caixa (usado pela moldura). Ouve depois do useTeclas (mesma fase, registrado
 * depois), então só vê o que ninguém tratou: bloqueia F1 a F11 no navegador e dá o Esc sem dono.
 */
export function useGuardaDeTeclas(escSemDono: () => boolean) {
  // Mantém o ouvinte do useTeclas ligado enquanto a moldura existir, sempre antes do da guarda.
  useTeclas({})
  const esc = useRef(escSemDono)
  esc.current = escSemDono

  useEffect(() => {
    const guardar = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
      if (TECLA_F_DO_NAVEGADOR.test(e.key)) {
        e.preventDefault()
        return
      }
      if (e.key === 'Escape' && !e.repeat) {
        // janela de outra origem aberta: ela cuida do próprio Esc
        if (document.querySelector('[aria-modal="true"]')) return
        if (esc.current()) e.preventDefault()
      }
    }
    window.addEventListener('keydown', guardar)
    return () => window.removeEventListener('keydown', guardar)
  }, [])
}
