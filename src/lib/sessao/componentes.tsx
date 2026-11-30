import { useSyncExternalStore, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { assinar, definirTerminal, entrar, lerEstado, recarregar, sair, trocarLoja } from './estado'
import { temPermissaoEm } from './montar'
import type { ErroSessao, EstadoSessao, Sessao } from './tipos'

export interface UsoSessao {
  estado: EstadoSessao
  situacao: EstadoSessao['situacao']
  /** A sessão pronta, ou null enquanto carrega / sem login / com erro. */
  sessao: Sessao | null
  erro: ErroSessao | null
  /** Sem chave = sempre true (com login). */
  temPermissao: (chave?: string | null) => boolean
  entrar: typeof entrar
  sair: typeof sair
  recarregar: typeof recarregar
  trocarLoja: typeof trocarLoja
  definirTerminal: typeof definirTerminal
}

/** Sessão do usuário logado. Funciona em qualquer tela, sem provedor. */
export function useSessao(): UsoSessao {
  const estado = useSyncExternalStore(assinar, lerEstado, lerEstado)
  const sessao = estado.situacao === 'pronta' ? estado.sessao : null
  return {
    estado,
    situacao: estado.situacao,
    sessao,
    erro: estado.situacao === 'erro' ? estado.erro : null,
    temPermissao: (chave) => temPermissaoEm(sessao, chave),
    entrar,
    sair,
    recarregar,
    trocarLoja,
    definirTerminal,
  }
}

/** Fora do React (manipulador de evento, função de tela): lê o estado atual. Não re-renderiza sozinho. */
export function temPermissao(chave?: string | null): boolean {
  const e = lerEstado()
  return temPermissaoEm(e.situacao === 'pronta' ? e.sessao : null, chave)
}

/** Caminho da tela de entrar do aplicativo atual: /host/entrar, /caixa/entrar… */
function entrarDoApp(pathname: string): string {
  const app = pathname.split('/').filter(Boolean)[0] ?? 'host'
  return `/${app}/entrar`
}

/** Monta /<app>/entrar?volta=<onde estava>. */
export function caminhoEntrar(pathname: string, search = '', entrarEm?: string): string {
  const volta = pathname + search
  const base = entrarEm ?? entrarDoApp(pathname)
  return volta && volta !== base ? `${base}?volta=${encodeURIComponent(volta)}` : base
}

/**
 * Só mostra os filhos com usuário logado e carregado.
 * Sem login (ou recusado pelo banco): leva para a tela de entrar, guardando onde estava em ?volta=.
 */
export function ExigeLogin({
  children,
  entrarEm,
  carregando = null,
}: {
  children: ReactNode
  /** Tela de entrar. Padrão: /<app>/entrar do aplicativo atual. */
  entrarEm?: string
  /** O que mostrar enquanto a sessão carrega. */
  carregando?: ReactNode
}) {
  const { situacao } = useSessao()
  const local = useLocation()
  if (situacao === 'carregando') return <>{carregando}</>
  if (situacao !== 'pronta') return <Navigate to={caminhoEntrar(local.pathname, local.search, entrarEm)} replace />
  return <>{children}</>
}

/** Só mostra os filhos se o usuário tiver a permissão. Senão mostra `senao` (padrão: nada). */
export function ExigePermissao({ chave, children, senao = null }: { chave: string; children: ReactNode; senao?: ReactNode }) {
  const { temPermissao: tem } = useSessao()
  return <>{tem(chave) ? children : senao}</>
}
