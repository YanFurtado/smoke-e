// H01 · Entrar no HOST. Login por usuário (ou e-mail) e senha, pelo Supabase Auth.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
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
import logo from '../../_moldura/marca/logo-verde.png'
import { CampoUsuario } from './CampoUsuario'
import { Tecla } from './Tecla'

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#134a52]'

/** Só volta para dentro do HOST (evita redirecionar para fora). */
export function destinoDepoisDeEntrar(volta: string | null): string {
  if (!volta || !volta.startsWith('/host') || volta.startsWith('//') || volta.startsWith('/host/entrar')) return '/host'
  return volta
}

type SituacaoServidor = 'verificando' | 'conectado' | 'desconectado'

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

function Aviso({ titulo, texto, tom }: { titulo: string; texto?: string; tom: 'aviso' | 'erro' }) {
  const cor = tom === 'erro' ? '#b4332f' : '#9a6400'
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className="relative mb-5 overflow-hidden rounded-lg border bg-white py-[10px] pl-4 pr-3"
      style={{ borderColor: `${cor}59` }}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: cor }} />
      <p className="text-[14px] font-medium leading-5 text-[#1c1b18]">{titulo}</p>
      {texto && <p className="mt-[2px] text-[13px] leading-5 text-[#55534d]">{texto}</p>}
    </div>
  )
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
      setEnviando(false) // re-render leva para a tela pedida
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

  const aviso = erros.geral
    ? { titulo: erros.geral, tom: 'erro' as const }
    : semAcesso && sessao
      ? { titulo: 'Sem acesso à Retaguarda', texto: `${sessao.usuario.nome} não tem permissão para entrar aqui. Entre com outro usuário.`, tom: 'aviso' as const }
      : veioSemAcesso && !sessao
        ? { titulo: 'Sem acesso à Retaguarda', texto: 'Entre com um usuário que tenha acesso.', tom: 'aviso' as const }
        : erroSessao
          ? { titulo: erroSessao.message, texto: 'Entre com outro usuário.', tom: 'erro' as const }
          : null

  const autoFocoSenha = !!escolhido

  return (
    <div className="flex min-h-dvh flex-col items-center bg-[#f4f3ef] px-4 font-['Inter',system-ui,sans-serif] text-[14px] leading-5 text-[#1c1b18] antialiased">
      <main className="mt-[72px] w-full max-w-[400px] md:my-auto md:pt-10">
        <form
          noValidate
          onSubmit={enviar}
          aria-labelledby="h01-titulo"
          className="rounded-xl border border-[#1c1b18]/10 bg-white p-6 md:rounded-2xl md:p-8"
        >
          <div className="flex items-center gap-[13px]">
            <img src={logo} alt="" width={55} height={48} className="h-12 w-[55px] object-contain" />
            <div>
              <div className="text-[15px] font-medium leading-5">Smoke House</div>
              <div className="mt-[2px] flex items-center gap-[6px] text-[13px] leading-[18px] text-[#55534d]">
                <span aria-hidden="true" className="size-2 rounded-full bg-[#134a52]" />
                Retaguarda
              </div>
            </div>
          </div>

          <h1 id="h01-titulo" className="mb-4 mt-8 text-[20px] font-medium leading-8 md:text-[24px]">
            Entrar
          </h1>

          {aviso && <Aviso {...aviso} />}

          <label htmlFor="h01-usuario" className="mb-1 block text-[13px] leading-4 text-[#55534d]">
            Usuário
          </label>
          <CampoUsuario
            id="h01-usuario"
            texto={texto}
            lembrados={lembrados}
            erro={erros.usuario}
            desativado={enviando}
            autoFocus={!autoFocoSenha}
            aoMudar={(t, u) => {
              setTexto(t)
              setEscolhido(u)
              if (erros.usuario || erros.geral) setErros({})
            }}
            aoEscolher={() => senhaRef.current?.focus()}
          />

          <label htmlFor="h01-senha" className="mb-1 mt-4 block text-[13px] leading-4 text-[#55534d]">
            Senha
          </label>
          <input
            ref={senhaRef}
            id="h01-senha"
            name="senha"
            type="password"
            autoComplete="current-password"
            autoFocus={autoFocoSenha}
            disabled={enviando}
            value={senha}
            aria-invalid={!!erros.senha}
            aria-describedby={erros.senha ? 'h01-senha-erro' : undefined}
            onChange={(e) => {
              setSenha(e.target.value)
              if (erros.senha || erros.geral) setErros({})
            }}
            className={`h-10 w-full rounded-lg border bg-white px-3 font-['Menlo',ui-monospace,monospace] text-[14px] leading-5 text-[#1c1b18] outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus:border-[#134a52] focus:shadow-[0_0_0_1px_#134a52] disabled:opacity-60 ${
              erros.senha ? 'border-[#b4332f]' : 'border-[#1c1b18]/16'
            }`}
          />
          {erros.senha && (
            <p id="h01-senha-erro" role="alert" className="mt-1 text-[12px] leading-4 text-[#b4332f]">
              {erros.senha}
            </p>
          )}

          <button
            type="submit"
            disabled={enviando}
            aria-busy={enviando}
            className={`mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#134a52] text-[14px] font-medium leading-5 text-white transition-opacity duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0f3d44] disabled:opacity-45 ${FOCO}`}
          >
            {enviando ? 'Entrando' : 'Entrar'}
            <Tecla escura>Enter</Tecla>
          </button>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-[#1c1b18]/10 pt-4 text-[12px] leading-4 text-[#77746c]">
            <span className="truncate">{loja ? textoLoja(loja, true) : ''}</span>
            <span className="shrink-0 font-['Menlo',ui-monospace,monospace]">Versão {VERSAO_SISTEMA}</span>
          </div>
        </form>
      </main>

      <footer className="hidden h-20 shrink-0 items-center justify-center gap-[6px] text-[12px] leading-4 text-[#55534d] md:flex" aria-live="polite">
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${servidor === 'conectado' ? 'bg-[#256d45]' : servidor === 'desconectado' ? 'bg-[#b4332f]' : 'bg-[#77746c]'}`}
        />
        {servidor === 'conectado' ? 'Servidor conectado' : servidor === 'desconectado' ? 'Sem conexão com o servidor' : 'Verificando o servidor'}
      </footer>
    </div>
  )
}
