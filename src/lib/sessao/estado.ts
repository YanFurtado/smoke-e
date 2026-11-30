// Estado da sessão: um só para o aplicativo inteiro (caixa, HOST), fora do React.
// O hook useSessao() lê daqui com useSyncExternalStore, então nenhuma moldura precisa montar provedor.
import { supabase } from '@/lib/supabase/cliente'
import { lojaPreferida, terminalDoAparelho, ultimaLoja } from './aparelho'
import { erroDoAuth, erroDoBanco, MSG_CREDENCIAIS } from './erros'
import { montarSessao, type MaterialSessao } from './montar'
import { emailDoLogin, lerLojas, lerTerminais, minhaSessao } from './stub-rpc'
import { ErroSessao, type DadosEntrar, type EstadoSessao, type Sessao } from './tipos'

type Ouvinte = () => void

let estado: EstadoSessao = { situacao: 'carregando' }
const ouvintes = new Set<Ouvinte>()
let iniciado = false
/** auth.uid() que o Auth diz estar logado agora (undefined = ainda não respondeu). */
let authAtual: string | null | undefined
/** auth.uid() cuja sessão já está em `estado` (pronta ou erro). */
let authCarregado: string | null = null
let carregamento: Promise<Sessao> | null = null
let carregandoId: string | null = null
/** Conta os carregamentos: só o último limpa `carregamento` ao terminar. */
let vez = 0
let material: MaterialSessao | null = null

function definir(novo: EstadoSessao) {
  estado = novo
  for (const o of [...ouvintes]) o()
}

export function lerEstado(): EstadoSessao {
  return estado
}

export function assinar(ouvinte: Ouvinte): () => void {
  iniciar()
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

/** Liga o estado ao Auth. Idempotente; chamado sozinho na primeira leitura do hook. */
export function iniciar() {
  if (iniciado) return
  iniciado = true
  supabase.auth.onAuthStateChange((evento, sessaoAuth) => {
    const id = sessaoAuth?.user?.id ?? null
    // Não chamar o supabase dentro deste retorno (trava o lock do Auth): adia para a próxima volta.
    setTimeout(() => void tratarAuth(evento, id), 0)
  })
}

async function tratarAuth(_evento: string, id: string | null) {
  authAtual = id
  if (!id) {
    authCarregado = null
    material = null
    if (estado.situacao !== 'anonimo') definir({ situacao: 'anonimo' })
    return
  }
  if (id === authCarregado && (estado.situacao === 'pronta' || estado.situacao === 'erro')) return
  try {
    await carregar(id)
  } catch {
    // o estado já ficou em 'erro'
  }
}

function aplicarMaterial(m: MaterialSessao): Sessao {
  const sessao = montarSessao(m, { lojaId: lojaPreferida.ler(), terminalId: terminalDoAparelho.ler() })
  material = m
  ultimaLoja.gravar({ sigla: sessao.loja.sigla, cidade: sessao.loja.cidade, uf: sessao.loja.uf })
  definir({ situacao: 'pronta', sessao })
  return sessao
}

function carregar(id: string, forcar = false): Promise<Sessao> {
  if (carregamento && carregandoId === id && !forcar) return carregamento
  const mesmaPessoa = authCarregado === id && estado.situacao === 'pronta'
  if (!mesmaPessoa) definir({ situacao: 'carregando' })
  carregandoId = id
  const minhaVez = ++vez
  const p = (async () => {
    try {
      const [bruta, lojas, terminais] = await Promise.all([
        minhaSessao(),
        lerLojas().catch(() => []),
        lerTerminais().catch(() => []),
      ])
      if (authAtual !== undefined && authAtual !== id) {
        throw new ErroSessao('nao_autenticado', 'A sessão mudou enquanto carregava. Entre de novo')
      }
      authCarregado = id
      return aplicarMaterial({ bruta, lojas, terminais })
    } catch (e) {
      const erro = e instanceof ErroSessao ? e : erroDoBanco(e)
      if (authAtual === undefined || authAtual === id) {
        authCarregado = id
        material = null
        definir({ situacao: 'erro', erro })
      }
      throw erro
    } finally {
      if (vez === minhaVez) {
        carregamento = null
        carregandoId = null
      }
    }
  })()
  carregamento = p
  return p
}

/**
 * Entra com login (ou e-mail) e senha. Resolve com a sessão já carregada.
 * Recusa com ErroSessao (mensagem pronta para a tela). Se o banco recusar o usuário, sai do Auth.
 */
export async function entrar({ usuario, senha }: DadosEntrar): Promise<Sessao> {
  iniciar()
  const quem = usuario.trim()
  if (!quem) throw new ErroSessao('usuario_vazio', 'Informe o usuário')
  if (!senha) throw new ErroSessao('senha_vazia', 'Informe a senha')

  let email: string | null = quem.includes('@') ? quem : null
  if (!email) {
    try {
      email = await emailDoLogin(quem)
    } catch (e) {
      throw erroDoBanco(e)
    }
    if (!email) throw new ErroSessao('credenciais', MSG_CREDENCIAIS)
  }

  let authId: string
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error || !data.user) throw error ?? new Error('sem usuário')
    authId = data.user.id
  } catch (e) {
    throw erroDoAuth(e)
  }

  authAtual = authId
  try {
    return await carregar(authId, true)
  } catch (e) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
    throw e instanceof ErroSessao ? e : erroDoBanco(e)
  }
}

/** Sai só neste aparelho (o terminal ao lado continua logado). */
export async function sair(): Promise<void> {
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } finally {
    authAtual = null
    authCarregado = null
    material = null
    definir({ situacao: 'anonimo' })
  }
}

/** Relê usuário e permissões do banco (ex.: depois de mudar permissões em H19). */
export async function recarregar(): Promise<Sessao | null> {
  const id = authCarregado ?? authAtual
  if (!id) return null
  return carregar(id, true)
}

/** Troca a loja de trabalho (só para quem vê as duas). Lembrado neste aparelho. */
export function trocarLoja(lojaId: string): Sessao | null {
  if (estado.situacao !== 'pronta' || !estado.sessao.lojas.some((l) => l.id === lojaId)) return null
  lojaPreferida.gravar(lojaId)
  return material ? aplicarMaterial(material) : null
}

/** Define o terminal deste aparelho (null = navegador sem terminal). Lembrado neste aparelho. */
export function definirTerminal(terminalId: string | null): Sessao | null {
  terminalDoAparelho.gravar(terminalId)
  return material && estado.situacao === 'pronta' ? aplicarMaterial(material) : null
}

// ---------- só para testes (ver testes.ts) ----------

/** Põe um estado pronto, sem Auth nem banco. */
export function _definirEstadoTeste(novo: EstadoSessao, m: MaterialSessao | null = null) {
  iniciado = true
  material = m
  authCarregado = novo.situacao === 'pronta' ? novo.sessao.usuario.id : null
  definir(novo)
}

/** Volta ao início (próximo uso liga no Auth de novo). */
export function _reiniciarTeste() {
  iniciado = false
  authAtual = undefined
  authCarregado = null
  carregamento = null
  carregandoId = null
  material = null
  estado = { situacao: 'carregando' }
  ouvintes.clear()
}
