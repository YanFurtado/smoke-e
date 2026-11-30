// Log de acessos do HOST (tabela acessos, RPC registrar_acesso). Falha no log nunca trava a tela.
import { registrarAcessoRpc, type AcaoAcesso } from './stub-rpc'

let ultimaTela: string | null = null

/**
 * Grava entrar, sair ou a abertura de uma tela (código, ex.: 'H03').
 * A mesma tela seguida não é gravada duas vezes (re-render, StrictMode); entrar e sair zeram isso.
 */
export async function registrarAcesso(tela: string | null, acao: AcaoAcesso = 'tela', usuarioId?: string): Promise<void> {
  if (acao === 'tela') {
    const chave = `${usuarioId ?? ''}|${tela ?? ''}`
    if (chave === ultimaTela) return
    ultimaTela = chave
  } else {
    ultimaTela = null
  }
  try {
    await registrarAcessoRpc(tela, acao)
  } catch (e) {
    if (acao === 'tela') ultimaTela = null
    console.warn('Não foi possível registrar o acesso', e)
  }
}

export function _zerarAcessosTeste() {
  ultimaTela = null
}
