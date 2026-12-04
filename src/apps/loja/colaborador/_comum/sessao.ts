/*
  Sessão do colaborador (C01 a C07). Não é o login do PDV: é o PIN do colaborador (tabela `colaboradores`),
  trocado pelo banco (colaborador_entrar) por um token de sessão de 12 horas.

  O que fica no aparelho (localStorage):
    smokehouse.colaborador.sessao   { token, expiraEm, id, nome, slug, sigla }  só o que o banco devolveu
    smokehouse.colaborador.perfis   [{ slug, nome, sigla, cor? }]               quem já entrou aqui (sem PIN, sem token)
  O PIN nunca é guardado: ele só existe no campo da C01, vai na chamada e o campo é esvaziado.

  Quem manda na validade é o servidor: a data guardada só evita mostrar a área com uma sessão que já venceu.
  Qualquer RPC que responder `sessao_expirada` derruba a sessão local (tratarErroDeSessao) e a guarda da
  área leva para a C01 com o aviso.
*/
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { apagar, gravarJson, lerJson } from '@/apps/loja/_moldura/armazenamento'
import { normalizarSlug } from '@/apps/loja/_moldura/caminhos'
import { colaboradorEntrar, colaboradorSair, ErroRpc } from '@/lib/rpc'
import { siglaDaLoja, type Sigla } from './lojas'

export const CHAVE_SESSAO = 'smokehouse.colaborador.sessao'
export const CHAVE_PERFIS = 'smokehouse.colaborador.perfis'
/** Aviso para a C01 mostrar uma vez ("Sessão expirada"). sessionStorage: some ao fechar a aba. */
export const CHAVE_AVISO = 'smokehouse.colaborador.aviso'
export const EVENTO_SESSAO = 'loja:colaborador-sessao'
export const MAX_PERFIS = 4

export interface SessaoColaborador {
  /** Token de sessão devolvido pelo banco (p_sessao das RPCs da área). */
  token: string
  /** Quando o banco diz que a sessão vence (ISO). */
  expiraEm: string
  id: string
  nome: string
  slug: string
  sigla: Sigla
}

export interface PerfilLembrado {
  slug: string
  nome: string
  sigla: Sigla
  /** Cor do avatar (colaboradores.cor), quando já se conhece. */
  cor?: string | null
}

export type MotivoSaida = 'expirada' | 'saiu'

export const MENSAGEM_EXPIRADA = 'Sessão expirada. Entre de novo com o seu PIN'

function sessaoValida(x: unknown): x is SessaoColaborador {
  const s = x as SessaoColaborador
  return (
    !!s &&
    typeof s.token === 'string' &&
    s.token.length > 0 &&
    typeof s.expiraEm === 'string' &&
    !Number.isNaN(new Date(s.expiraEm).getTime()) &&
    typeof s.id === 'string' &&
    typeof s.nome === 'string' &&
    typeof s.slug === 'string' &&
    siglaDaLoja(s.sigla) !== null
  )
}

function avisarMudanca() {
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_SESSAO))
  } catch {
    /* sem window */
  }
}

/** Sessão guardada que ainda não venceu, ou null. Vencida é apagada. */
export function lerSessao(agora: number = Date.now()): SessaoColaborador | null {
  const s = lerJson<unknown>(CHAVE_SESSAO)
  if (!sessaoValida(s)) return null
  if (new Date(s.expiraEm).getTime() <= agora) {
    apagar(CHAVE_SESSAO)
    return null
  }
  return s
}

/** Só o token de uma sessão que vale (para as chamadas ao banco). */
export function tokenAtual(): string | null {
  return lerSessao()?.token ?? null
}

export function gravarSessao(s: SessaoColaborador) {
  gravarJson(CHAVE_SESSAO, s)
  avisarMudanca()
}

/** Apaga a sessão deste aparelho (não avisa o banco). `expirada` deixa o aviso para a C01. */
export function encerrarLocal(motivo: MotivoSaida = 'saiu') {
  apagar(CHAVE_SESSAO)
  if (motivo === 'expirada') gravarJson(CHAVE_AVISO, MENSAGEM_EXPIRADA, 'sessao')
  avisarMudanca()
}

/** Aviso deixado por encerrarLocal('expirada') (só lê; quem mostrou chama limparAvisoDeSessao). */
export function lerAvisoDeSessao(): string | null {
  const a = lerJson<string>(CHAVE_AVISO, 'sessao')
  return typeof a === 'string' ? a : null
}

export function limparAvisoDeSessao() {
  apagar(CHAVE_AVISO, 'sessao')
}

/** Quem entrou neste aparelho, do mais recente para o mais antigo. */
export function lerPerfis(): PerfilLembrado[] {
  const lista = lerJson<unknown>(CHAVE_PERFIS)
  if (!Array.isArray(lista)) return []
  return lista
    .filter((p): p is PerfilLembrado => !!p && typeof p.slug === 'string' && typeof p.nome === 'string' && siglaDaLoja(p.sigla) !== null)
    .slice(0, MAX_PERFIS)
}

export function lembrarPerfil(perfil: PerfilLembrado) {
  const todos = lerPerfis()
  const antigo = todos.find((p) => p.slug === perfil.slug && p.sigla === perfil.sigla)
  const sem = todos.filter((p) => p !== antigo)
  gravarJson(CHAVE_PERFIS, [{ ...perfil, cor: perfil.cor ?? antigo?.cor ?? null }, ...sem].slice(0, MAX_PERFIS))
}

export function esquecerPerfil(slug: string, sigla: Sigla) {
  gravarJson(
    CHAVE_PERFIS,
    lerPerfis().filter((p) => !(p.slug === slug && p.sigla === sigla)),
  )
}

export interface DadosDeEntrada {
  sigla: Sigla
  /** Usuário do colaborador: o final do link de venda (/loja/pnz/v/carla → "carla"). */
  slug: string
  pin: string
}

/** Texto para a tela quando o usuário digitado não tem o formato de um link (antes de gastar uma tentativa). */
export const ERRO_USUARIO = 'Digite o seu usuário, o final do seu link de venda (ex.: carla)'

/**
 * Entra com o PIN. O banco confere (bcrypt), conta as tentativas (5 erros em 15 min bloqueiam) e devolve a
 * sessão. Erros chegam como ErroRpc: `pin_incorreto`, `muitas_tentativas`, `sem_conexao`…
 */
export async function entrar({ sigla, slug, pin }: DadosDeEntrada): Promise<SessaoColaborador> {
  const usuario = normalizarSlug(slug)
  if (!usuario) throw new ErroRpc('usuario_invalido', ERRO_USUARIO)
  const r = await colaboradorEntrar({ p_loja: sigla.toUpperCase(), p_colaborador: usuario, p_pin: pin })
  const sessao: SessaoColaborador = {
    token: r.sessao,
    expiraEm: r.expira_em,
    id: r.colaborador_id,
    nome: r.nome,
    slug: r.slug,
    sigla: siglaDaLoja(r.loja) ?? sigla,
  }
  gravarSessao(sessao)
  lembrarPerfil({ slug: sessao.slug, nome: sessao.nome, sigla: sessao.sigla })
  return sessao
}

/** Encerra a sessão no banco (sem travar se estiver sem rede) e neste aparelho. */
export async function sair(): Promise<void> {
  const token = tokenAtual()
  encerrarLocal('saiu')
  if (!token) return
  try {
    await colaboradorSair({ p_sessao: token })
  } catch {
    /* sem rede: a sessão local já foi apagada e a do banco vence sozinha em 12 h */
  }
}

/** Para quem recebe um erro de RPC: sessão vencida derruba a sessão local. Devolve o próprio erro. */
export function tratarErroDeSessao<E>(erro: E): E {
  if (erro instanceof ErroRpc && erro.codigo === 'sessao_expirada') encerrarLocal('expirada')
  return erro
}

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO_SESSAO, aviso)
  window.addEventListener('storage', aviso)
  return () => {
    window.removeEventListener(EVENTO_SESSAO, aviso)
    window.removeEventListener('storage', aviso)
  }
}

function bruto(): string {
  try {
    return window.localStorage.getItem(CHAVE_SESSAO) ?? ''
  } catch {
    return ''
  }
}

/**
 * Sessão do colaborador (null sem sessão ou com sessão vencida). Acompanha as outras abas e vence sozinha na hora
 * em que o banco disse que vence.
 */
export function useSessaoColaborador(): SessaoColaborador | null {
  const guardado = useSyncExternalStore(assinar, bruto, () => '')
  // `guardado` muda quando esta ou outra aba entra ou sai; o relógio só entra em cena no timeout abaixo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sessao = useMemo(() => lerSessao(), [guardado])
  useEffect(() => {
    if (!sessao) return
    const falta = new Date(sessao.expiraEm).getTime() - Date.now()
    // setTimeout aceita até ~24 dias; a sessão dura 12 h
    const t = setTimeout(() => encerrarLocal('expirada'), Math.max(0, Math.min(falta, 2 ** 31 - 1)))
    return () => clearTimeout(t)
  }, [sessao])
  return sessao
}
