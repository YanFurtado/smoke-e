// Data de hoje do servidor (hora da loja) para as telas do estoque. Sem ela a tela não adivinha: o relógio do
// computador pode estar errado ou em outro fuso, e período, vencimento e "hoje" dependem desta data.
// Falhou: erro com "Tentar de novo" (tentarDeNovo), nunca a data do computador.
import { useCallback, useEffect, useState } from 'react'

export function useDataDoServidor(carregar: () => Promise<string>) {
  const [hoje, setHoje] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let vivo = true
    setErro(null)
    carregar()
      .then((d) => vivo && setHoje(d))
      .catch(() => vivo && setErro('Não foi possível obter a data do servidor'))
    return () => {
      vivo = false
    }
    // carregar vem de dados.ts (estável); só recarrega no "Tentar de novo"
  }, [tentativa]) // eslint-disable-line react-hooks/exhaustive-deps

  const tentarDeNovo = useCallback(() => setTentativa((n) => n + 1), [])
  return { hoje, erro, tentarDeNovo }
}

/** O servidor corta respostas em 1.000 linhas (max_rows do PostgREST). Resposta com esse tamanho pode estar cortada. */
export const LIMITE_LINHAS = 1000
