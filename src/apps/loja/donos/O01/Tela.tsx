/*
  O01 · Entrar no painel dos donos (prévias: smokehouse-ecommerce/design/figcraft/previas/O01_*).
  Login de verdade: usuário e senha do sistema (Supabase Auth, a mesma sessão de @/lib/sessao) e a permissão
  loja.painel (ou loja.pedidos, que só abre os pedidos). Não existe mais o PIN 2026 do protótipo, e o cadastro
  público do Auth está fechado. Quem já entrou no HOST ou no caixa com essa permissão passa direto.
*/
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ErroSessao, temPermissaoEm, useSessao } from '@/lib/sessao'
import { BotaoLoja, logoBranco, TituloPincel } from '@/ui/loja'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLoja } from '../../_moldura/contexto'
import { destinoDepoisDeEntrar, podeUsarPainel } from '../_comum/acesso'
import { CampoEscuro } from './CampoEscuro'

interface Erros {
  usuario?: string
  senha?: string
  geral?: string
}

export default function EntrarDonos() {
  const { sessao, erro: erroSessao, temPermissao, entrar, sair } = useSessao()
  const { siglaSalva } = useLoja()
  const [params] = useSearchParams()
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [erros, setErros] = useState<Erros>({})
  const [enviando, setEnviando] = useState(false)
  const usuarioRef = useRef<HTMLInputElement>(null)
  const senhaRef = useRef<HTMLInputElement>(null)

  const semAcesso = !!sessao && !podeUsarPainel(temPermissao)

  // Já está dentro e pode usar o painel: segue para onde ia.
  if (sessao && !semAcesso && !enviando) {
    return <Navigate to={destinoDepoisDeEntrar(params.get('volta'), temPermissao)} replace />
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando) return
    const novos: Erros = {}
    if (!usuario.trim()) novos.usuario = 'Informe o usuário'
    if (!senha) novos.senha = 'Informe a senha'
    setErros(novos)
    if (novos.usuario || novos.senha) {
      if (novos.usuario) usuarioRef.current?.focus()
      else senhaRef.current?.focus()
      return
    }

    setEnviando(true)
    try {
      const s = await entrar({ usuario: usuario.trim(), senha })
      if (!podeUsarPainel((k) => temPermissaoEm(s, k))) {
        await sair()
        setSenha('')
        setErros({ geral: `${s.usuario.nome} não tem acesso ao painel dos donos. Entre com outro usuário.` })
        setEnviando(false)
        return
      }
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

  const aviso =
    erros.geral ??
    (semAcesso && sessao ? `${sessao.usuario.nome} não tem permissão para o painel dos donos. Entre com outro usuário.` : null) ??
    erroSessao?.message ??
    null

  return (
    <section
      aria-labelledby="o01-titulo"
      className="loja-escuro relative grid min-h-dvh place-items-center overflow-hidden bg-loja-preto px-4 py-12 text-white"
      data-tela="O01"
    >
      <div className="grid w-full max-w-[400px] justify-items-center gap-5 text-center tablet:gap-6">
        <img src={logoBranco} alt="Smoke House Tabacaria" className="w-[150px] tablet:w-[170px]" />
        <div className="grid gap-2">
          <TituloPincel como="h1" tamanho="categoria" claro className="text-[38px]! tablet:text-[46px]!">
            <span id="o01-titulo">
              Painel dos <em>donos</em>
            </span>
          </TituloPincel>
          <p className="mx-auto max-w-[330px] text-[15px] leading-snug text-white/85 tablet:max-w-none">Financeiro, pedidos, equipe e agenda das duas lojas</p>
        </div>

        <form noValidate onSubmit={enviar} aria-labelledby="o01-titulo" className="grid w-full gap-4 text-left">
          {aviso && (
            <p role="alert" className="rounded-controle border border-[#ff7b7d]/40 bg-[#ff7b7d]/10 px-3.5 py-3 text-[13px] font-medium text-[#ff9ea0]">
              {aviso}
            </p>
          )}
          <CampoEscuro
            ref={usuarioRef}
            rotulo="Usuário"
            name="usuario"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            disabled={enviando}
            value={usuario}
            erro={erros.usuario}
            onChange={(e) => {
              setUsuario(e.target.value)
              if (erros.usuario || erros.geral) setErros({})
            }}
          />
          <CampoEscuro
            ref={senhaRef}
            rotulo="Senha"
            name="senha"
            type="password"
            alternarSenha
            autoComplete="current-password"
            disabled={enviando}
            value={senha}
            erro={erros.senha}
            onChange={(e) => {
              setSenha(e.target.value)
              if (erros.senha || erros.geral) setErros({})
            }}
          />
          <BotaoLoja type="submit" variante="verde" tamanho="grande" larguraTotal disabled={enviando} aria-busy={enviando} className="mt-1 h-13!">
            {enviando ? 'Entrando' : 'Entrar'}
          </BotaoLoja>
        </form>

        <p className="max-w-[330px] text-[13px] leading-relaxed text-white/60">Use o mesmo usuário e a mesma senha do sistema da loja.</p>
        <Link
          to={siglaSalva ? caminhoLoja.inicio(siglaSalva) : caminhoLoja.escolher()}
          className="border-b border-white/40 pb-0.5 text-[15px] font-medium text-white transition-colors duration-150 ease-padrao hover:border-white"
        >
          Voltar para a loja
        </Link>
      </div>
    </section>
  )
}
