/*
  Leitura de dados do painel: carrega ao montar e quando as dependências mudam, ignora resposta atrasada,
  mantém o que já estava na tela enquanto recarrega e devolve o erro em texto pronto para a tela.
*/
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'

export interface UsoDados<T> {
  dados: T | null
  /** Texto do erro (ErroRpc.message), ou null. */
  erro: string | null
  /** true na primeira carga e em cada recarga. */
  carregando: boolean
  recarregar: () => void
}

export function mensagemDoErro(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Não foi possível carregar. Tente de novo'
}

export function useDados<T>(carregar: () => Promise<T>, deps: DependencyList): UsoDados<T> {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)
  const vez = useRef(0)
  const funcao = useRef(carregar)
  funcao.current = carregar

  useEffect(() => {
    const minha = ++vez.current
    setCarregando(true)
    funcao.current().then(
      (d) => {
        if (vez.current !== minha) return
        setDados(d)
        setErro(null)
        setCarregando(false)
      },
      (e) => {
        if (vez.current !== minha) return
        setErro(mensagemDoErro(e))
        setCarregando(false)
      },
    )
    return () => {
      vez.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao])

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])
  return { dados, erro, carregando, recarregar }
}

