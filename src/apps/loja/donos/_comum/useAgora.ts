/*
  Hora do servidor (RPC agora, via @/lib/sessao): é daqui que o painel sabe o que é "hoje".
  Recarrega a cada minuto; enquanto não responde, devolve null (as telas mostram a data sem "hoje").
*/
import { useEffect, useState } from 'react'
import { agoraServidor } from '@/lib/sessao'

export function useAgora(): string | null {
  const [agora, setAgora] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    const ler = () =>
      agoraServidor().then(
        (v) => vivo && setAgora(v),
        () => undefined,
      )
    void ler()
    const timer = setInterval(ler, 60_000)
    return () => {
      vivo = false
      clearInterval(timer)
    }
  }, [])
  return agora
}
