/*
  Tempo real do banco (README do rpc, BD-07): pedidos_site é publicada no Realtime e a RLS filtra por loja. Pedido novo
  ou mudança de situação (inclusive feita pelo colaborador no celular) chega aqui e vira um aviso 'pedidos'.
  Se o canal não abrir (sem rede, sem permissão), a tela continua funcionando: só não atualiza sozinha.
*/
import { supabase } from '@/lib/supabase/cliente'
import { avisarMudanca } from './mudancas'

/** Liga o canal dos pedidos. Devolve a função que desliga. Agrupa rajadas (várias linhas de uma vez) num aviso só. */
export function assinarPedidos(aoMudar: () => void = () => avisarMudanca('pedidos')): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const canal = supabase
      .channel('donos-pedidos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_site' }, () => {
        clearTimeout(timer)
        timer = setTimeout(aoMudar, 400)
      })
      .subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(canal)
    }
  } catch {
    return () => clearTimeout(timer)
  }
}
