// Monta o objeto Sessao a partir do que o banco devolveu. Função pura (testável sem banco).
import { ErroSessao, type LojaSessao, type Sessao, type TerminalSessao } from './tipos'
import type { LojaLinha, MinhaSessaoBruta, TerminalLinha } from './stub-rpc'

export interface MaterialSessao {
  bruta: MinhaSessaoBruta
  /** Linhas de lojas (com cidade). Pode vir vazio se a leitura falhou. */
  lojas: LojaLinha[]
  /** Terminais das lojas visíveis. Pode vir vazio se a leitura falhou. */
  terminais: TerminalLinha[]
}

export interface PreferenciasAparelho {
  lojaId?: string | null
  terminalId?: string | null
}

/**
 * Escolha da loja:
 *  1. a loja do usuário (usuarios.loja_id), quando ele é de uma loja só;
 *  2. a preferida neste aparelho (quem vê as duas);
 *  3. a loja do terminal deste aparelho;
 *  4. a loja do terminal fixo do usuário;
 *  5. a primeira loja visível.
 * Terminal: o deste aparelho, se for da loja escolhida e estiver ativo; senão o fixo do usuário, se for da loja; senão nenhum.
 */
export function montarSessao({ bruta, lojas: linhasLoja, terminais }: MaterialSessao, pref: PreferenciasAparelho = {}): Sessao {
  const detalhe = new Map(linhasLoja.map((l) => [l.id, l]))
  const lojas: LojaSessao[] = (bruta.lojas ?? []).map((l) => ({
    id: l.id,
    sigla: l.codigo,
    nome: l.nome,
    uf: l.uf,
    cidade: detalhe.get(l.id)?.cidade ?? null,
  }))
  if (lojas.length === 0) throw new ErroSessao('sem_loja', 'Nenhuma loja liberada para este usuário')

  const visivel = (id: string | null | undefined) => (id ? lojas.find((l) => l.id === id) : undefined)
  const terminalAparelho = pref.terminalId ? terminais.find((t) => t.id === pref.terminalId) : undefined

  const loja =
    visivel(bruta.loja_id) ??
    visivel(pref.lojaId) ??
    visivel(terminalAparelho?.loja_id) ??
    visivel(bruta.terminal_fixo?.loja_id) ??
    lojas[0]

  let terminal: TerminalSessao | null = null
  if (terminalAparelho && terminalAparelho.loja_id === loja.id && terminalAparelho.ativo) {
    terminal = {
      id: terminalAparelho.id,
      numero: Number(terminalAparelho.numero),
      nome: terminalAparelho.nome,
      lojaId: terminalAparelho.loja_id,
      serieNfce: Number(terminalAparelho.serie_nfce),
    }
  } else if (bruta.terminal_fixo && bruta.terminal_fixo.loja_id === loja.id) {
    const t = bruta.terminal_fixo
    terminal = { id: t.id, numero: Number(t.numero), nome: t.nome, lojaId: t.loja_id, serieNfce: Number(t.serie_nfce) }
  }

  const p = bruta.perfil
  return {
    usuario: {
      id: bruta.usuario.id,
      nome: bruta.usuario.nome,
      login: bruta.usuario.login,
      principal: !!bruta.usuario.principal,
      perfil: {
        id: p?.id ?? '',
        codigo: p?.codigo ?? '',
        nome: p?.nome ?? '',
        ehAdministrador: !!p?.eh_administrador,
        autorizaCaixa: !!p?.autoriza_caixa,
        limiteDesconto: Number(p?.limite_desconto ?? 0),
      },
    },
    loja,
    lojas,
    terminal,
    permissoes: new Set(bruta.permissoes ?? []),
    agoraServidor: bruta.agora,
  }
}

/** Sem chave = tela livre depois do login. O principal já vem com todas as chaves de minha_sessao(). */
export function temPermissaoEm(sessao: Sessao | null | undefined, chave?: string | null): boolean {
  if (!sessao) return false
  if (!chave) return true
  return sessao.usuario.principal || sessao.permissoes.has(chave)
}
