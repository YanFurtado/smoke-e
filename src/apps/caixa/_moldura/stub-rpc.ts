// Stub até o pdv-banco publicar o wrapper em src/lib/rpc/. Na junção, trocar por:
//   import { agora } from '@/lib/rpc'
//
// A RPC public.agora() já existe no banco (supabase/migrations/0001_base.sql, nível "publico"),
// então este stub chama a função de verdade; o que falta é só o wrapper tipado.
//
// Assinatura pedida ao pdv-banco:
//   agora(): Promise<Date>   // public.agora() -> timestamptz (hora do servidor, controlável nos testes)

import { lerTimestamp } from './relogio'

export async function agora(): Promise<Date> {
  // Import tardio: o cliente do Supabase só é criado quando a moldura pede a hora
  // (os testes passam uma fonte falsa e nunca chegam aqui).
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase.rpc('agora')
  if (error) throw error
  if (typeof data !== 'string') throw new Error('agora() não devolveu a hora')
  return new Date(lerTimestamp(data))
}
