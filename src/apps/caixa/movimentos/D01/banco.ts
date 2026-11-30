// D01 · tudo o que a situação do caixa e o Abrir caixa pedem ao banco (um lugar só, para os testes trocarem).
//   terminal_info (RPC)   terminal, loja, usuário fixo, caixa aberto, fundo de troco sugerido, hora do servidor
//   caixas (leitura RLS)  último caixa fechado do terminal: "Caixa de Arthur · fechado às 18:12 · 24/11/2026"
//   abrir_caixa (RPC)     confere a senha do usuário fixo e cria o caixa (hora do servidor)
//   tempo real            mudanças em caixas daquele terminal (abriu, fechou, fechou à meia-noite)
import { abrirCaixa, terminalInfo, type TerminalInfo } from '@/lib/rpc'

export type { TerminalInfo }

export interface CaixaFechado {
  id: string
  /** "Caixa de [usuário]": nunca o número interno do caixa. */
  usuarioNome: string
  abertoEm: string
  fechadoEm: string
  /** Fechado sozinho à meia-noite. */
  automatico: boolean
}

export function lerTerminal(terminalId: string): Promise<TerminalInfo> {
  return terminalInfo({ p_terminal_id: terminalId })
}

type LinhaCaixa = {
  id: string
  aberto_em: string
  fechado_em: string | null
  fechado_automaticamente: boolean
  usuario: { nome: string } | { nome: string }[] | null
}

/** Último caixa fechado do terminal (ou null se o terminal nunca teve caixa). */
export async function lerUltimoFechado(terminalId: string): Promise<CaixaFechado | null> {
  const { supabase } = await import('@/lib/supabase/cliente')
  const { data, error } = await supabase
    .from('caixas')
    .select('id, aberto_em, fechado_em, fechado_automaticamente, usuario:usuarios!caixas_usuario_id_fkey(nome)')
    .eq('terminal_id', terminalId)
    .not('fechado_em', 'is', null)
    .order('fechado_em', { ascending: false })
    .limit(1)
  if (error) throw error
  const linha = (data as unknown as LinhaCaixa[] | null)?.[0]
  if (!linha || !linha.fechado_em) return null
  const usuario = Array.isArray(linha.usuario) ? linha.usuario[0] : linha.usuario
  return {
    id: linha.id,
    usuarioNome: usuario?.nome ?? '',
    abertoEm: linha.aberto_em,
    fechadoEm: linha.fechado_em,
    automatico: linha.fechado_automaticamente,
  }
}

/** Abre o caixa do usuário fixo do terminal. Devolve o id do caixa novo. Erros vêm como ErroRpc. */
export function abrir(terminalId: string, senha: string, fundoTroco: number): Promise<string> {
  return abrirCaixa({ p_terminal_id: terminalId, p_senha: senha, p_fundo_troco: fundoTroco })
}

/**
 * Avisa quando um caixa do terminal muda (aberto, fechado no D22, fechado à meia-noite, ou noutra aba).
 * Devolve a função que desliga. Sem tempo real (sem conexão), a situação ainda se atualiza pelas
 * releituras periódicas do useSituacaoCaixa.
 */
export function assinarCaixas(terminalId: string, aoMudar: () => void): () => void {
  let desligar: (() => void) | null = null
  let cancelado = false
  void import('@/lib/supabase/cliente')
    .then(({ supabase }) => {
      if (cancelado) return
      const canal = supabase
        .channel(`caixa-terminal:${terminalId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'caixas', filter: `terminal_id=eq.${terminalId}` }, () => aoMudar())
        .subscribe()
      desligar = () => void supabase.removeChannel(canal)
    })
    .catch(() => {})
  return () => {
    cancelado = true
    desligar?.()
  }
}
