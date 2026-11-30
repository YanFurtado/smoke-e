// Situação do servidor e hora do servidor sincronizada (rodapé e relógio do Caixa livre).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { agora as agoraDoBanco } from './stub-rpc'
import { horaDoServidor, msAteProximoSegundo, sincroniaDe, type Sincronia } from './relogio'

export type SituacaoServidor = 'conectando' | 'conectado' | 'sem-conexao'

interface ServidorCtx {
  situacao: SituacaoServidor
  /** Hora do servidor neste instante (ms), ou null antes da primeira resposta do banco. */
  agora: () => number | null
  /** Pede uma nova sincronia (ex.: depois de uma falha). */
  sincronizar: () => void
}

const ServidorContext = createContext<ServidorCtx>({
  situacao: 'conectando',
  agora: () => null,
  sincronizar: () => {},
})

/** Hora do servidor arredondada ao segundo; muda uma vez por segundo. */
const RelogioContext = createContext<number | null>(null)

export interface ProvedorServidorProps {
  children: ReactNode
  /** De onde vem a hora do servidor. Padrão: RPC agora() do banco. */
  fonte?: () => Promise<Date>
  /** Relógio monotônico do navegador. Padrão: performance.now (os testes trocam). */
  monotonico?: () => number
  /** Intervalo entre sincronias com o servidor conectado. */
  intervaloMs?: number
  /** Intervalo entre tentativas sem conexão. */
  intervaloSemConexaoMs?: number
}

const monotonicoPadrao = () => performance.now()

export function ProvedorServidor({
  children,
  fonte = agoraDoBanco,
  monotonico = monotonicoPadrao,
  intervaloMs = 30_000,
  intervaloSemConexaoMs = 10_000,
}: ProvedorServidorProps) {
  const [situacao, setSituacao] = useState<SituacaoServidor>('conectando')
  const [sincronizado, setSincronizado] = useState(false)
  const sinc = useRef<Sincronia | null>(null)
  const pedido = useRef(0)
  const montado = useRef(true)
  const fonteRef = useRef(fonte)
  fonteRef.current = fonte
  const monoRef = useRef(monotonico)
  monoRef.current = monotonico

  const sincronizar = useCallback(async () => {
    const meu = ++pedido.current
    const antes = monoRef.current()
    try {
      const servidor = await fonteRef.current()
      const depois = monoRef.current()
      // Resposta velha (outra sincronia saiu depois) ou tela já fechada: descarta.
      if (!montado.current || meu !== pedido.current) return
      sinc.current = sincroniaDe(antes, depois, servidor.getTime())
      setSincronizado(true)
      setSituacao('conectado')
    } catch {
      if (!montado.current || meu !== pedido.current) return
      setSituacao('sem-conexao')
    }
  }, [])

  // Primeira sincronia e as seguintes, mais rápidas enquanto estiver sem conexão.
  useEffect(() => {
    montado.current = true
    void sincronizar()
    return () => {
      montado.current = false
    }
  }, [sincronizar])

  useEffect(() => {
    if (situacao === 'conectando') return
    const id = setInterval(() => void sincronizar(), situacao === 'sem-conexao' ? intervaloSemConexaoMs : intervaloMs)
    return () => clearInterval(id)
  }, [situacao, sincronizar, intervaloMs, intervaloSemConexaoMs])

  // Rede caiu, voltou, ou a tela voltou a ficar visível (o computador pode ter dormido).
  useEffect(() => {
    const caiu = () => setSituacao('sem-conexao')
    const voltou = () => void sincronizar()
    const visivel = () => {
      if (document.visibilityState === 'visible') void sincronizar()
    }
    window.addEventListener('offline', caiu)
    window.addEventListener('online', voltou)
    document.addEventListener('visibilitychange', visivel)
    return () => {
      window.removeEventListener('offline', caiu)
      window.removeEventListener('online', voltou)
      document.removeEventListener('visibilitychange', visivel)
    }
  }, [sincronizar])

  const agora = useCallback(() => (sinc.current ? horaDoServidor(sinc.current, monoRef.current()) : null), [])

  const valor = useMemo<ServidorCtx>(
    () => ({ situacao, agora, sincronizar: () => void sincronizar() }),
    [situacao, agora, sincronizar],
  )

  return (
    <ServidorContext.Provider value={valor}>
      <ProvedorRelogio ativo={sincronizado} agora={agora} aoDesviar={valor.sincronizar}>
        {children}
      </ProvedorRelogio>
    </ServidorContext.Provider>
  )
}

/**
 * Relógio em contexto próprio: só quem mostra a hora renderiza a cada segundo.
 * Se o relógio de parede andar diferente do monotônico (computador dormiu), pede nova sincronia.
 */
function ProvedorRelogio({
  ativo,
  agora,
  aoDesviar,
  children,
}: {
  ativo: boolean
  agora: () => number | null
  aoDesviar: () => void
  children: ReactNode
}) {
  const [segundo, setSegundo] = useState<number | null>(null)
  const desviar = useRef(aoDesviar)
  desviar.current = aoDesviar

  useEffect(() => {
    if (!ativo) return
    let timer: ReturnType<typeof setTimeout>
    let ultimo: { parede: number; servidor: number } | null = null
    const tique = () => {
      const ms = agora()
      if (ms == null) return
      const parede = Date.now()
      if (ultimo && Math.abs(parede - ultimo.parede - (ms - ultimo.servidor)) > 2000) desviar.current()
      ultimo = { parede, servidor: ms }
      setSegundo(Math.floor(ms / 1000) * 1000)
      timer = setTimeout(tique, msAteProximoSegundo(ms) + 5)
    }
    tique()
    return () => clearTimeout(timer)
  }, [ativo, agora])

  return <RelogioContext.Provider value={segundo}>{children}</RelogioContext.Provider>
}

/** Hora do servidor (ms, no segundo cheio) para mostrar na tela. null até a primeira resposta do banco. */
export function useHoraServidor(): number | null {
  return useContext(RelogioContext)
}

/** "conectando", "conectado" ou "sem-conexao". */
export function useSituacaoServidor(): SituacaoServidor {
  return useContext(ServidorContext).situacao
}

/**
 * Função que lê a hora do servidor no momento em que é chamada (sem renderizar a cada segundo).
 * Só para mostrar: regra de data e prazo é sempre do banco (agora() dentro da RPC).
 */
export function useAgoraServidor(): () => number | null {
  return useContext(ServidorContext).agora
}
