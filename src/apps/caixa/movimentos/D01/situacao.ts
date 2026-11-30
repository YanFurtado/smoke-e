// Situação do caixa do terminal, para a moldura do caixa decidir a tela:
//
//   const { situacao } = useSituacaoCaixa()
//   'aberto'        caixa aberto no terminal                         → D02 (Caixa livre / venda)
//   'fechado'       sem caixa aberto; o último fechado vem em ultimoFechado → D23 (Caixa fechado)
//   'sem_caixa'     o terminal nunca teve caixa                      → D01 (Abrir caixa) direto
//   'sem_terminal'  navegador sem terminal definido                  → nem vende nem abre caixa
//   'carregando' / 'erro'
//
// Um estado só por terminal, dividido entre todas as telas que usam o hook (a moldura, o D01, o D23):
// quando o D01 abre o caixa, todas veem 'aberto' na hora. Atualiza pelo tempo real da tabela caixas
// (filtrada pelo terminal), ao voltar a aba para a frente e, como reserva, a cada 30 s.
import { useSyncExternalStore } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { useSessaoCaixa } from '@/apps/caixa/_moldura'
import { assinarCaixas, lerTerminal, lerUltimoFechado, type CaixaFechado, type TerminalInfo } from './banco'

export type SituacaoCaixa = 'carregando' | 'aberto' | 'fechado' | 'sem_caixa' | 'sem_terminal' | 'erro'

export interface EstadoCaixa {
  situacao: SituacaoCaixa
  /** Retorno do terminal_info (terminal, loja, usuário fixo, caixa aberto, fundo sugerido, hora do servidor). */
  info: TerminalInfo | null
  /** Caixa aberto do terminal (situacao 'aberto'). */
  caixa: TerminalInfo['caixa']
  /** Último caixa fechado do terminal (situacao 'fechado'). */
  ultimoFechado: CaixaFechado | null
  /** Mensagem da falha (situacao 'erro'). */
  erro: string | null
}

export interface UsoSituacaoCaixa extends EstadoCaixa {
  /** Relê do banco (o D01 chama depois de abrir; o D22 pode chamar depois de fechar). */
  recarregar: () => Promise<void>
}

const INICIAL: EstadoCaixa = { situacao: 'carregando', info: null, caixa: null, ultimoFechado: null, erro: null }
const SEM_TERMINAL: EstadoCaixa = { ...INICIAL, situacao: 'sem_terminal' }

export const INTERVALO_RELEITURA_MS = 30_000

class EstadoDoTerminal {
  estado: EstadoCaixa = INICIAL
  private ouvintes = new Set<() => void>()
  private pedido = 0
  private desligar: (() => void) | null = null

  constructor(readonly terminalId: string) {}

  assinar = (fn: () => void) => {
    this.ouvintes.add(fn)
    if (this.ouvintes.size === 1) this.ligar()
    return () => {
      this.ouvintes.delete(fn)
      if (this.ouvintes.size === 0) this.desligarTudo()
    }
  }

  ler = () => this.estado

  private definir(novo: EstadoCaixa) {
    this.estado = novo
    this.ouvintes.forEach((fn) => fn())
  }

  recarregar = (): Promise<void> => {
    const meu = ++this.pedido
    const tarefa = (async () => {
      try {
        const info = await lerTerminal(this.terminalId)
        let ultimoFechado: CaixaFechado | null = null
        if (!info.caixa) {
          // Sem a leitura do último caixa a tela ainda funciona: só não mostra "Caixa de … · fechado às …".
          ultimoFechado = await lerUltimoFechado(this.terminalId).catch(() => null)
        }
        if (meu !== this.pedido) return
        this.definir({
          situacao: info.caixa ? 'aberto' : ultimoFechado ? 'fechado' : 'sem_caixa',
          info,
          caixa: info.caixa ?? null,
          ultimoFechado,
          erro: null,
        })
      } catch (e) {
        if (meu !== this.pedido) return
        const mensagem = e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo'
        // Já sabia a situação e a releitura falhou (rede caiu): mantém o que sabia.
        if (this.estado.situacao !== 'carregando' && this.estado.situacao !== 'erro') return
        this.definir({ ...INICIAL, situacao: 'erro', erro: mensagem })
      }
    })()
    return tarefa
  }

  private ligar() {
    void this.recarregar()
    const pararTempoReal = assinarCaixas(this.terminalId, () => void this.recarregar())
    const intervalo = setInterval(() => void this.recarregar(), INTERVALO_RELEITURA_MS)
    const visivel = () => {
      if (document.visibilityState === 'visible') void this.recarregar()
    }
    const voltou = () => void this.recarregar()
    document.addEventListener('visibilitychange', visivel)
    window.addEventListener('online', voltou)
    this.desligar = () => {
      pararTempoReal()
      clearInterval(intervalo)
      document.removeEventListener('visibilitychange', visivel)
      window.removeEventListener('online', voltou)
    }
  }

  // Fica no mapa (no máximo um terminal por aparelho) e guarda a última situação: quem assinar de novo
  // vê o que se sabia enquanto relê.
  private desligarTudo() {
    this.desligar?.()
    this.desligar = null
    this.pedido++
  }
}

const terminais = new Map<string, EstadoDoTerminal>()

function doTerminal(id: string): EstadoDoTerminal {
  let t = terminais.get(id)
  if (!t) {
    t = new EstadoDoTerminal(id)
    terminais.set(id, t)
  }
  return t
}

const nada = () => () => {}
const lerSemTerminal = () => SEM_TERMINAL
const recarregarNada = () => Promise.resolve()

/** Situação do caixa do terminal deste aparelho (useSessaoCaixa().terminal). */
export function useSituacaoCaixa(): UsoSituacaoCaixa {
  const terminalId = useSessaoCaixa().terminal?.id ?? null
  const fonte = terminalId ? doTerminal(terminalId) : null
  const estado = useSyncExternalStore(fonte ? fonte.assinar : nada, fonte ? fonte.ler : lerSemTerminal, fonte ? fonte.ler : lerSemTerminal)
  return { ...estado, recarregar: fonte ? fonte.recarregar : recarregarNada }
}

/** Relê a situação de um terminal fora de componente (ex.: depois de fechar o caixa no D22). */
export function recarregarSituacaoCaixa(terminalId: string): Promise<void> {
  return terminais.get(terminalId)?.recarregar() ?? Promise.resolve()
}

/** Só para testes: esquece tudo. */
export function _zerarSituacaoCaixa() {
  terminais.clear()
}
