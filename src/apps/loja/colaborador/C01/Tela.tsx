/*
  C01 · Entrar na área do colaborador (prévias: smokehouse-ecommerce/design/figcraft/previas/C01_*).
  Loja + usuário + PIN de 4 a 6 números. O banco confere o PIN (colaborador_entrar) e devolve uma sessão de 12 h;
  só o token fica no aparelho (sessao.ts). O PIN some do campo na hora do envio, certo ou errado.

  Como o banco não publica a lista de colaboradores (só quem tem o link conhece o usuário), os cartões da prévia
  mostram quem já entrou neste aparelho; no primeiro acesso, ou em "Outro colaborador", escolhe-se a loja e digita-se
  o usuário (o final do link de venda: /loja/pnz/v/carla → "carla").
  Esc limpa o PIN e, com o PIN vazio, volta para a loja.
*/
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { CenaStickers, type PosicaoSticker } from '@/apps/loja/_moldura/CenaStickers'
import { CHAVES, lerJson } from '@/apps/loja/_moldura/armazenamento'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { ErroRpc } from '@/lib/rpc'
import { cx, Icone, useTamanho, useTeclas, type Tamanho } from '@/ui'
import { BotaoLoja, logoBranco, TituloPincel } from '@/ui/loja'
import { Avatar } from '../_comum/Avatar'
import { caminhoColaborador, destinoSeguro } from '../_comum/caminhos'
import { LOJAS_DO_COLABORADOR, SIGLAS, siglaDaLoja, type Sigla } from '../_comum/lojas'
import {
  entrar,
  ERRO_USUARIO,
  esquecerPerfil,
  lerAvisoDeSessao,
  lerPerfis,
  limparAvisoDeSessao,
  useSessaoColaborador,
  type PerfilLembrado,
} from '../_comum/sessao'
import { PIN_MIN, PinCampo } from './PinCampo'

const CENA: Record<Tamanho, { quadro: [number, number]; stickers: PosicaoSticker[] }> = {
  computador: {
    quadro: [1440, 900],
    stickers: [
      { nome: 'trevo', x: 190, y: 90, largura: 110 },
      { nome: 'cinzeiro', x: 90, y: 280, largura: 130 },
      { nome: 'narguile', x: -10, y: 590, largura: 120 },
      { nome: 'charuto', x: 1300, y: 160, largura: 120 },
      { nome: 'zippo', x: 1250, y: 520, largura: 130 },
      { nome: 'pinca', x: 1190, y: 730, largura: 140 },
    ],
  },
  tablet: {
    quadro: [1180, 820],
    stickers: [
      { nome: 'trevo', x: 70, y: 70, largura: 100 },
      { nome: 'narguile', x: -10, y: 560, largura: 110 },
      { nome: 'charuto', x: 1050, y: 120, largura: 110 },
      { nome: 'zippo', x: 1020, y: 560, largura: 120 },
    ],
  },
  celular: {
    quadro: [390, 844],
    stickers: [
      { nome: 'trevo', x: 12, y: 24, largura: 56 },
      { nome: 'charuto', x: 318, y: 18, largura: 64 },
    ],
  },
}

interface Alvo {
  slug: string
  sigla: Sigla
  nome?: string
  cor?: string | null
}

const chaveDe = (a: Pick<Alvo, 'slug' | 'sigla'>) => `${a.sigla}/${a.slug}`

function siglaInicial(): Sigla {
  return siglaDaLoja(lerJson<string>(CHAVES.sigla)) ?? 'pnz'
}

function CartaoPerfil({ perfil, ativo, aoEscolher }: { perfil: PerfilLembrado; ativo: boolean; aoEscolher: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={aoEscolher}
      className={cx(
        'relative grid min-w-0 justify-items-center gap-1 rounded-cartao border-2 px-2 pb-3.5 pt-4 transition-colors duration-150 tablet:w-[136px]',
        ativo ? 'border-loja-verde bg-[#13241b]' : 'border-white/10 bg-loja-preto-2 hover:border-white/25',
      )}
    >
      {ativo && (
        <span aria-hidden="true" className="absolute right-2 top-2 grid size-[18px] place-items-center rounded-full bg-loja-verde text-white">
          <Icone nome="ok" tamanho={12} />
        </span>
      )}
      <Avatar nome={perfil.nome} cor={perfil.cor} tamanho={44} />
      <b className="mt-1 max-w-full truncate text-[15px] font-semibold">{perfil.nome}</b>
      <small className="text-xs text-white/65">Loja {LOJAS_DO_COLABORADOR[perfil.sigla].codigo}</small>
    </button>
  )
}

export default function Entrar() {
  const sessao = useSessaoColaborador()
  const local = useLocation()
  const navegar = useNavigate()
  const tamanho = useTamanho()
  const idErro = useId()

  const [perfis, setPerfis] = useState<PerfilLembrado[]>(() => lerPerfis())
  const [alvo, setAlvo] = useState<Alvo | null>(() => perfis[0] ?? null)
  const [outro, setOutro] = useState(() => perfis.length === 0)
  const [sigla, setSigla] = useState<Sigla>(siglaInicial)
  const [usuario, setUsuario] = useState('')
  const [pin, setPin] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [aviso] = useState(() => lerAvisoDeSessao())
  const pinRef = useRef<HTMLInputElement>(null)
  const usuarioRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (aviso) limparAvisoDeSessao()
  }, [aviso])

  // com um colaborador já escolhido, o cursor vai direto para o PIN
  const chaveAlvo = !outro && alvo ? chaveDe(alvo) : ''
  useEffect(() => {
    if (chaveAlvo) pinRef.current?.focus()
  }, [chaveAlvo])

  useTeclas({
    Esc: () => {
      if (pin) setPin('')
      else navegar(caminhoLoja.escolher())
    },
  })

  if (sessao) return <Navigate to={destinoSeguro((local.state as { de?: unknown } | null)?.de) ?? caminhoColaborador.inicio} replace />

  const quem = outro ? null : alvo
  const nomeDoPin = quem?.nome ? `PIN de ${quem.nome}` : 'PIN'

  function escolher(p: PerfilLembrado) {
    setAlvo({ slug: p.slug, sigla: p.sigla, nome: p.nome, cor: p.cor })
    setOutro(false)
    setPin('')
    setErro(null)
  }

  function escolherOutro() {
    setOutro(true)
    setPin('')
    setErro(null)
    requestAnimationFrame(() => usuarioRef.current?.focus())
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (enviando) return
    const dados = quem ? { slug: quem.slug, sigla: quem.sigla } : { slug: usuario, sigla }
    if (!dados.slug.trim()) {
      setErro(ERRO_USUARIO)
      usuarioRef.current?.focus()
      return
    }
    if (pin.length < PIN_MIN) {
      setErro('O PIN tem de 4 a 6 números')
      pinRef.current?.focus()
      return
    }
    setEnviando(true)
    setErro(null)
    try {
      await entrar({ ...dados, pin })
      setPin('')
    } catch (err) {
      setErro(err instanceof ErroRpc ? err.message : 'Não foi possível entrar. Confira a internet e tente de novo')
      setPin('')
      pinRef.current?.focus()
    } finally {
      setEnviando(false)
    }
  }

  function tirarDaLista(p: Alvo) {
    esquecerPerfil(p.slug, p.sigla)
    const resto = lerPerfis()
    setPerfis(resto)
    setAlvo(resto[0] ?? null)
    setOutro(resto.length === 0)
    setPin('')
  }

  const cena = CENA[tamanho]
  const faltaUsuario = erro === ERRO_USUARIO

  return (
    <section
      aria-labelledby="c01-titulo"
      data-tela="C01"
      className="loja-escuro relative grid min-h-dvh content-center overflow-hidden bg-loja-preto px-4 py-10 text-white"
    >
      <CenaStickers quadro={cena.quadro} stickers={cena.stickers} />
      <form onSubmit={enviar} noValidate className="relative z-10 mx-auto grid w-full max-w-[640px] justify-items-center text-center">
        <img src={logoBranco} alt="Smoke House Tabacaria" className="w-[104px] tablet:w-[150px]" />
        <TituloPincel como="h1" tamanho="pagina" claro className="mt-5 tablet:mt-7">
          <span id="c01-titulo">
            Área do <em>colaborador</em>
          </span>
        </TituloPincel>
        <p className="mt-2 text-sm text-white/85 tablet:text-base">
          {perfis.length > 0 && !outro ? 'Escolha seu nome e digite o PIN' : 'Escolha a loja, digite seu usuário e o PIN'}
        </p>

        {aviso && (
          <p role="status" className="mt-4 rounded-controle bg-white/10 px-4 py-2 text-[13px] text-white">
            {aviso}
          </p>
        )}

        {perfis.length > 0 && (
          <div role="group" aria-label="Quem está entrando" className="mt-6 grid w-full grid-cols-3 gap-3 tablet:flex tablet:flex-wrap tablet:justify-center">
            {perfis.map((p) => (
              <CartaoPerfil key={chaveDe(p)} perfil={p} ativo={!outro && !!alvo && chaveDe(alvo) === chaveDe(p)} aoEscolher={() => escolher(p)} />
            ))}
            {perfis.length < 4 && (
              <button
                type="button"
                aria-pressed={outro}
                onClick={escolherOutro}
                className={cx(
                  'grid min-w-0 content-center justify-items-center gap-1 rounded-cartao border-2 border-dashed px-2 py-4 transition-colors duration-150 tablet:w-[136px]',
                  outro ? 'border-loja-verde bg-[#13241b]' : 'border-white/20 hover:border-white/40',
                )}
              >
                <span className="grid size-11 place-items-center rounded-full bg-white/10">
                  <Icone nome="mais" tamanho={20} />
                </span>
                <b className="mt-1 text-[15px] font-semibold">Outro</b>
                <small className="text-xs text-white/65">colaborador</small>
              </button>
            )}
          </div>
        )}

        {outro && (
          <div className="mt-6 grid w-full max-w-[360px] gap-4 text-left">
            <fieldset>
              <legend className="text-[13px] font-medium text-white/80">Loja</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {SIGLAS.map((s) => (
                  <label key={s} className="block cursor-pointer">
                    <input type="radio" name="c01-loja" value={s} checked={sigla === s} onChange={() => setSigla(s)} className="peer sr-only" />
                    <span className="grid h-14 content-center rounded-controle border-[1.5px] border-white/15 bg-loja-preto-2 px-3 text-center peer-checked:border-loja-verde peer-checked:bg-[#13241b] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-loja-amarelo">
                      <b className="text-sm font-semibold">{LOJAS_DO_COLABORADOR[s].codigo}</b>
                      <small className="truncate text-xs text-white/65">{LOJAS_DO_COLABORADOR[s].cidade}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="text-[13px] font-medium text-white/80">Usuário</span>
              <input
                ref={usuarioRef}
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                spellCheck={false}
                placeholder="o final do seu link, ex.: carla"
                aria-invalid={faltaUsuario || undefined}
                aria-describedby={faltaUsuario ? idErro : undefined}
                className="mt-1.5 h-12 w-full rounded-controle border-[1.5px] border-white/15 bg-loja-preto-2 px-3.5 text-base text-white outline-none placeholder:text-white/40 focus:border-loja-verde tablet:text-[15px]"
              />
            </label>
          </div>
        )}

        <p className="mt-7 text-[13px] font-semibold text-white/80">{nomeDoPin}</p>
        <div className="mt-3">
          <PinCampo
            ref={pinRef}
            valor={pin}
            aoMudar={(v) => {
              setPin(v)
              if (erro) setErro(null)
            }}
            aoEnviar={() => void enviar()}
            rotulo={`${nomeDoPin} (de 4 a 6 números)`}
            idErro={erro && !faltaUsuario ? idErro : undefined}
            invalido={!!erro && !faltaUsuario}
          />
        </div>

        <p id={idErro} role="alert" className="mt-3 min-h-5 text-[13px] font-medium text-[#ff8a8c]">
          {erro}
        </p>

        <BotaoLoja type="submit" variante="verde" tamanho="grande" larguraTotal disabled={enviando || pin.length < PIN_MIN} className="mt-3 max-w-[360px]">
          {enviando ? 'Entrando…' : 'Entrar'}
        </BotaoLoja>

        {quem && (
          <button type="button" onClick={() => tirarDaLista(quem)} className="mt-4 text-xs text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
            Tirar {quem.nome ?? 'este colaborador'} da lista deste aparelho
          </button>
        )}

        <Link
          to={caminhoLoja.escolher()}
          className="mt-6 text-sm text-white/85 underline decoration-white/40 decoration-1 underline-offset-[6px] hover:text-white"
        >
          Voltar para a loja
        </Link>
      </form>
    </section>
  )
}
