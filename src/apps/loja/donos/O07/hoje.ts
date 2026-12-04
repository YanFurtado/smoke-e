/*
  "Hoje" da Agenda (O07): a data da hora do servidor (fuso da loja), nunca a do aparelho. Se o servidor não responder, a tela
  mostra o erro com "Tentar de novo" em vez de esperar sem dizer nada. Lê de novo a cada minuto (a tela aberta na virada do dia).
*/
import { useEffect } from 'react'
import { agoraServidor } from '@/lib/sessao'
import { dataLocal } from '../_comum/formato'
import { useDados } from '../_comum/useDados'

export function useHoje(): { hoje: string | null; erro: string | null; tentar: () => void } {
  const { dados, erro, recarregar } = useDados(async () => {
    const agora = await agoraServidor()
    if (typeof agora !== 'string' || Number.isNaN(Date.parse(agora))) throw new Error('O servidor devolveu uma hora que não dá para ler')
    return dataLocal(agora)
  }, [])
  useEffect(() => {
    const timer = setInterval(recarregar, 60_000)
    return () => clearInterval(timer)
  }, [recarregar])
  return { hoje: dados, erro: dados ? null : erro, tentar: recarregar }
}
