// Disponível ao vivo: enquanto a busca está aberta, estoque e reservas de outros terminais (e do site)
// mudam o "Estoque" da lista. Ouve estoque_saldos e reservas da loja (BD-07) e pede a busca de novo.
import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase/cliente'

let seq = 0

export function useEstoqueAoVivo(lojaId: string | null | undefined, ativo: boolean, aoMudar: () => void) {
  const fn = useRef(aoMudar)
  fn.current = aoMudar

  useEffect(() => {
    if (!ativo || !lojaId || typeof WebSocket === 'undefined') return
    let espera: ReturnType<typeof setTimeout> | undefined
    const avisar = () => {
      clearTimeout(espera)
      espera = setTimeout(() => fn.current(), 250)
    }
    let canal: ReturnType<typeof supabase.channel> | null = null
    try {
      // tópico próprio: o canal `loja:<id>` (com Presence) é da tela de venda
      canal = supabase.channel(`busca-produto:${lojaId}:${++seq}`)
      for (const tabela of ['estoque_saldos', 'reservas']) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela, filter: `loja_id=eq.${lojaId}` }, avisar)
      }
      canal.subscribe()
    } catch {
      canal = null
    }
    return () => {
      clearTimeout(espera)
      if (canal) void supabase.removeChannel(canal)
    }
  }, [lojaId, ativo])
}
