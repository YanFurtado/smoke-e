// H01 · Entrar no HOST. Login por usuário (ou e-mail) e senha, pelo Supabase Auth. Fora da moldura (semMoldura).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Aviso, Botao, Campo, CampoCombo, Situacao, type TomAviso } from '@/ui'
import logo from '@/ui/assets/logo-verde.png'
import {
  agoraServidor,
  ErroSessao,
  registrarAcesso,
  temPermissaoEm,
  ultimaLoja,
  useSessao,
  usuariosLembrados,
  type UsuarioLembrado,
} from '@/lib/sessao'
import { textoLoja, VERSAO_SISTEMA } from '../../_moldura/constantes'
import { PERMISSAO_HOST } from '../../_moldura/menu'

/** Só volta para dentro do HOST (evita redirecionar para fora). */
export function destinoDepoisDeEntrar(volta: string | null): string {
  if (!volta || !volta.startsWith('/host') || volta.startsWith('//') || volta.startsWith('/host/entrar')) return '/host'
  return volta
}

type SituacaoServidor = 'verificando' | 'conectado' | 'desconectado'

/** Pergunta a hora ao servidor (RPC agora, liberada ao anon) para mostrar se ele responde. */
function useServidor(): SituacaoServidor {
  const [s, setS] = useState<SituacaoServidor>('verificando')
  useEffect(() => {
    let vivo = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const verificar = async () => {
      clearTimeout(timer)
      try {
        await agoraServidor()
        if (vivo) setS('conectado')
      } catch {
        if (vivo) {
          setS('desconectado')
          timer = setTimeout(verificar, 15000)
        }
      }
    }
    void verificar()
    const online = () => void verificar()
    const offline = () => setS('desconectado')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      vivo = false
      clearTimeout(timer)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [])
  return s
}

interface Erros {
  usuario?: string
  senha?: string
  geral?: string
}

export default function TelaEntrar() {
  const { sessao, erro: erroSessao, temPermissao, entrar, sair } = useSessao()
  const local = useLocation()
  const [params] = useSearchParams()
  const servidor = useServidor()

  const [lembrados] = useState<UsuarioLembrado[]>(() => usuariosLembrados.ler())
  const [loja] = useState(() => ultimaLoja.ler())
  const [texto, setTexto] = useState(() => lembrados[0]?.nome ?? '')
  const [escolhido, setEscolhido] = useState<UsuarioLembrado | null>(() => lembrados[0] ?? null)
  const [senha, setSenha] = useState('')
  const [erros, setErros] = useState<Erros>({})
  const [enviando, setEnviando] = useState(false)
  const senhaRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = 'Entrar · Retaguarda · Smoke House'
  }, [])

  const semAcesso = !!sessao && !temPermissao(PERMISSAO_HOST)
  const veioSemAcesso = (local.state as { semAcesso?: boolean } | null)?.semAcesso === true

  // Já está dentro e pode usar o HOST: segue para onde ia.
  if (sessao && !semAcesso && !enviando) {
    return <Navigate to={destinoDepoisDeEntrar(params.get('volta'))} replace />
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando) return
    const usuario = (escolhido?.login ?? texto).trim()
    const novos: Erros = {}
    if (!usuario) novos.usuario = 'Informe o usuário'
    if (!senha) novos.senha = 'Informe a senha'
    setErros(novos)
    if (novos.usuario || novos.senha) {
      if (novos.usuario) document.getElementById('h01-usuario')?.focus()
      else senhaRef.current?.focus()
      return
    }

    setEnviando(true)
    try {
      const s = await entrar({ usuario, senha })
      if (!temPermissaoEm(s, PERMISSAO_HOST)) {
        await sair()
        setSenha('')
        setErros({ geral: `${s.usuario.nome} não tem acesso à Retaguarda. Entre com outro usuário.` })
        setEnviando(false)
        return
      }
      usuariosLembrados.lembrar({ login: s.usuario.login, nome: s.usuario.nome })
      await registrarAcesso('H01', 'entrar')
      setEnviando(false) // o próximo render leva para a tela pedida
    } catch (err) {
      const erro = err instanceof ErroSessao ? err : new ErroSessao('desconhecido', 'Não foi possível entrar. Tente de novo')
      setSenha('')
      if (erro.codigo === 'usuario_vazio') setErros({ usuario: erro.message })
      else if (erro.codigo === 'senha_vazia' || erro.codigo === 'credenciais') setErros({ senha: erro.message })
      else setErros({ geral: erro.message })
      setEnviando(false)
      requestAnimationFrame(() => senhaRef.current?.focus())
    }
  }

  const aviso: { titulo: string; texto?: string; tom: TomAviso } | null = erros.geral
    ? { titulo: erros.geral, tom: 'erro' }
    : semAcesso && sessao
      ? { titulo: 'Sem acesso à Retaguarda', texto: `${sessao.usuario.nome} não tem permissão para entrar aqui. Entre com outro usuário.`, tom: 'aviso' }
      : veioSemAcesso && !sessao
        ? { titulo: 'Sem acesso à Retaguarda', texto: 'Entre com um usuário que tenha acesso.', tom: 'aviso' }
        : erroSessao
          ? { titulo: erroSessao.message, texto: 'Entre com outro usuário.', tom: 'erro' }
          : null

  return (
    <div data-app="host" className="flex min-h-dvh flex-col items-center bg-fundo px-4 text-tinta">
      <main className="mt-[72px] w-full max-w-[400px] tablet:my-auto tablet:pt-10">
        <form
          noValidate
          onSubmit={enviar}
          aria-labelledby="h01-titulo"
          className="rounded-cartao border border-linha bg-cartao p-6 tablet:rounded-janela tablet:p-8"
        >
          <div className="flex items-center gap-[13px]">
            <img src={logo} alt="" width={55} height={48} className="h-12 w-[55px] object-contain" />
            <div className="flex flex-col">
              <span className="text-destaque font-medium leading-5">Smoke House</span>
              <span className="mt-0.5 inline-flex items-center gap-1.5 text-celula leading-[18px] text-secundario">
                <span aria-hidden className="size-2 rounded-full bg-app" />
                Retaguarda
              </span>
            </div>
          </div>

          <h1 id="h01-titulo" className="mb-4 mt-8 text-pagina-celular font-medium tablet:text-pagina">
            Entrar
          </h1>

          {aviso && (
            <Aviso tom={aviso.tom} titulo={aviso.titulo} className="mb-5">
              {aviso.texto}
            </Aviso>
          )}

          {/* A lista vem do aparelho (o anon não lê os usuários do banco): ver aparelho.ts da sessão. */}
          <CampoCombo<UsuarioLembrado>
            id="h01-usuario"
            rotulo="Usuário"
            name="usuario"
            autoComplete="username"
            placeholder="Seu usuário"
            rotuloLista="Usuários deste aparelho"
            rotuloBotao="Escolher usuário"
            texto={texto}
            opcoes={lembrados}
            chaveDe={(u) => u.login}
            rotuloDe={(u) => u.nome}
            detalheDe={(u) => u.login}
            erro={erros.usuario}
            desativado={enviando}
            autoFocus={!escolhido}
            aoMudar={(t, u) => {
              setTexto(t)
              setEscolhido(u)
              if (erros.usuario || erros.geral) setErros({})
            }}
            aoEscolher={() => senhaRef.current?.focus()}
          />

          <Campo
            ref={senhaRef}
            id="h01-senha"
            className="mt-4"
            rotulo="Senha"
            name="senha"
            type="password"
            mono
            autoComplete="current-password"
            autoFocus={!!escolhido}
            disabled={enviando}
            value={senha}
            erro={erros.senha}
            onChange={(e) => {
              setSenha(e.target.value)
              if (erros.senha || erros.geral) setErros({})
            }}
          />

          <Botao type="submit" variante="principal" tecla="Enter" larguraTotal disabled={enviando} aria-busy={enviando} className="mt-6 h-11">
            {enviando ? 'Entrando' : 'Entrar'}
          </Botao>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-linha pt-4 text-meta text-apagado">
            <span className="truncate">{loja ? textoLoja(loja, true) : ''}</span>
            <span className="shrink-0 font-mono">Versão {VERSAO_SISTEMA}</span>
          </div>
        </form>
      </main>

      <footer aria-live="polite" className="hidden h-20 shrink-0 items-center justify-center tablet:flex">
        <Situacao tom={servidor === 'conectado' ? 'positivo' : servidor === 'desconectado' ? 'erro' : 'apagado'} className="text-meta text-secundario">
          {servidor === 'conectado' ? 'Servidor conectado' : servidor === 'desconectado' ? 'Sem conexão com o servidor' : 'Verificando o servidor'}
        </Situacao>
      </footer>
    </div>
  )
}
