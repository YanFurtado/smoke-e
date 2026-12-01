/*
  Moldura da loja (/loja/...). Envolve todas as telas do app "loja":
  - E01 Confirmação de idade: sem 18+ confirmado, nenhuma tela da vitrine aparece; a E01 entra no lugar,
    sem mudar a URL (o link do colaborador e o link de um produto continuam valendo depois do "Sim").
  - E02 Escolha da loja: tela cheia, sem topo.
  - Demais telas da vitrine (E03 a E15): topo, barra de baixo no celular, rodapé, WhatsApp e painéis.
  - Modo checkout (E09 a E12) no celular: sem barra de baixo, rodapé e WhatsApp (a tela põe a própria barra
    fixa embaixo). E09 a E11 também trocam o topo pelo reduzido ("Finalizar pedido", sem faixa de avisos nem
    busca); a E12 (pedido enviado) mantém o topo normal, como na prévia. Tablet e computador: tudo normal.
    Exigem a sigla de uma loja na URL (/loja/pnz/...); sem ela, voltam para a E02.
  - E15 (link do colaborador, /loja/<sigla>/v/<nome>): só confere, grava e manda para a vitrine, que pede
    a idade. Passa direto, como as rotas de prévia de teste (código terminando em -previa).
  - Área do colaborador (C..) e painel dos donos (O..): só o contexto, sem topo e sem a pergunta de idade.
  Como as telas usam isto: README.md desta pasta.
*/
import { Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useMatches } from 'react-router-dom'
import { BotaoLoja } from '@/ui/loja'
import rotaIdade from '../vitrine/E01/rota'
import { BarraInferior } from './BarraInferior'
import { Cabecalho, FaixaAvisos } from './Cabecalho'
import { caminhoLoja } from './caminhos'
import { ProvedorLoja, useLoja, useLojaAtual } from './contexto'
import { IconeWhatsApp } from './Icones'
import { listarPaineis } from './paineis'
import { FaixaColaborador } from '../vitrine/E15'
import { Rodape } from './Rodape'
import { TopoCheckout } from './TopoCheckout'
import { useTamanho } from '@/ui/useTamanho'
import './moldura.css'

const PAINEIS = listarPaineis()

export type TipoTela = 'idade' | 'escolha' | 'vitrine' | 'area'

/** Modo checkout (só no celular): 'etapas' = E09 a E11 (topo reduzido); 'pedido' = E12 (topo normal). */
export type ModoCheckout = 'etapas' | 'pedido'

export function modoCheckoutDaTela(codigo: string | undefined): ModoCheckout | null {
  if (codigo === 'E09' || codigo === 'E10' || codigo === 'E11') return 'etapas'
  if (codigo === 'E12') return 'pedido'
  return null
}

/** Pelo código da tela: E01, E02, as outras E (e a página não encontrada) e o que passa direto. */
export function tipoDaTela(codigo: string | undefined): TipoTela {
  if (codigo === 'E01') return 'idade'
  if (codigo === 'E02') return 'escolha'
  if (codigo === 'E15' || codigo?.endsWith('-previa')) return 'area'
  if (!codigo || /^E\d/.test(codigo) || codigo === 'LOJA-404') return 'vitrine'
  return 'area'
}

interface Handle {
  codigo?: string
  titulo?: string
}

function useTelaAtual(): Handle {
  const matches = useMatches()
  for (let i = matches.length - 1; i >= 0; i--) {
    const h = matches[i].handle as Handle | undefined
    if (h?.codigo) return h
  }
  return {}
}

export default function MolduraLoja() {
  return (
    <ProvedorLoja>
      <Portaria />
    </ProvedorLoja>
  )
}

function Raiz({ children }: { children: ReactNode }) {
  return <div className="loja min-h-dvh">{children}</div>
}

function Portaria() {
  const { idadeConfirmada, loja, lojasCarregando } = useLoja()
  const tela = useTelaAtual()
  const tipo = tipoDaTela(tela.codigo)
  const local = useLocation()

  useEffect(() => {
    document.title = tela.titulo ? `${tela.titulo} · Smoke House` : 'Smoke House'
  }, [tela.titulo])
  useEffect(() => {
    if (local.hash) return
    try {
      window.scrollTo({ top: 0 })
    } catch {
      /* jsdom */
    }
  }, [local.pathname, local.hash])

  if (tipo === 'area' || tipo === 'idade')
    return (
      <Raiz>
        <Outlet />
      </Raiz>
    )
  if (!idadeConfirmada) {
    const TelaIdade = rotaIdade.Componente
    return (
      <Raiz>
        <Suspense fallback={null}>
          <TelaIdade />
        </Suspense>
      </Raiz>
    )
  }
  if (tipo === 'escolha')
    return (
      <Raiz>
        <Outlet />
      </Raiz>
    )
  if (lojasCarregando) return <Raiz>{null}</Raiz>
  if (!loja) return <Navigate to={caminhoLoja.escolher()} replace />
  return (
    <Vitrine checkout={modoCheckoutDaTela(tela.codigo)}>
      <Outlet />
    </Vitrine>
  )
}

function BotaoWhatsApp({ acimaDaBarra }: { acimaDaBarra: boolean }) {
  const { loja } = useLojaAtual()
  const texto = `Olá, Smoke House ${loja.codigo}! Vim pelo site e tenho uma dúvida.`
  return (
    <a
      href={`https://api.whatsapp.com/send?phone=${loja.whatsapp}&text=${encodeURIComponent(texto)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Falar no WhatsApp da loja ${loja.codigo}`}
      title={`Dúvidas? Fale com a loja ${loja.codigo}`}
      className={`fixed right-4 z-30 grid size-13 place-items-center rounded-full bg-loja-verde-botao text-white shadow-[0_6px_16px_rgb(0_0_0/0.18)] transition-transform hover:scale-105 ${
        acimaDaBarra ? 'bottom-[calc(var(--loja-base,0px)+16px)]' : 'bottom-6'
      }`}
    >
      <IconeWhatsApp tamanho={26} />
    </a>
  )
}

function AvisoRapido({ acimaDaBarra }: { acimaDaBarra: boolean }) {
  const { aviso } = useLoja()
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-4 z-50 flex justify-center ${
        acimaDaBarra ? 'bottom-[calc(var(--loja-base,0px)+16px)]' : 'bottom-6'
      }`}
    >
      {aviso && (
        <p key={aviso.id} className="loja-aviso max-w-md rounded-controle bg-loja-preto px-4 py-3 text-center text-[13px] text-white shadow-[0_8px_24px_rgb(0_0_0/0.25)]">
          {aviso.texto}
        </p>
      )}
    </div>
  )
}

function AvisoCookies({ acimaDaBarra }: { acimaDaBarra: boolean }) {
  const { sigla, cookies, escolherCookies } = useLojaAtual()
  if (cookies) return null
  return (
    <section
      role="region"
      aria-label="Aviso de cookies"
      className={`loja-escuro fixed inset-x-3 z-40 mx-auto max-w-[720px] rounded-cartao bg-loja-preto-2 p-4 text-[13px] leading-relaxed text-white/85 shadow-[0_12px_32px_rgb(0_0_0/0.35)] tablet:flex tablet:items-center tablet:gap-4 ${
        acimaDaBarra ? 'bottom-[calc(var(--loja-base,0px)+12px)]' : 'bottom-4'
      }`}
    >
      <p className="tablet:flex-1">
        Usamos cookies essenciais para o site funcionar e, com a sua permissão, cookies de medição para entender como você navega e
        melhorar as ofertas.{' '}
        <Link to={caminhoLoja.ajuda(sigla, 'privacidade')} className="font-semibold text-white underline decoration-loja-amarelo decoration-2 underline-offset-4">
          Política de privacidade
        </Link>
      </p>
      <div className="mt-3 flex gap-2 tablet:mt-0 tablet:shrink-0">
        <BotaoLoja variante="verde" onClick={() => escolherCookies('todos')}>
          Aceitar todos
        </BotaoLoja>
        <BotaoLoja variante="contorno" onClick={() => escolherCookies('essenciais')} className="border-white/35! bg-transparent! text-white! hover:bg-white/8!">
          Só os essenciais
        </BotaoLoja>
      </div>
    </section>
  )
}

function Vitrine({ children, checkout = null }: { children: ReactNode; checkout?: ModoCheckout | null }) {
  const { loja, painel, fecharPainel } = useLojaAtual()
  const celular = useTamanho() === 'celular'
  const modoCheckout = celular ? checkout : null
  const raiz = useRef<HTMLDivElement>(null)
  const topo = useRef<HTMLElement>(null)

  // --loja-topo: onde o topo fixo termina na janela (os painéis abrem logo abaixo).
  // --loja-base: altura da barra de baixo do celular, com a área segura (0 sem ela: tablet, computador e modo checkout).
  // Painéis, avisos e o botão do WhatsApp se apoiam nela em vez de supor 64 px.
  useLayoutEffect(() => {
    const barra = () => raiz.current?.querySelector<HTMLElement>('[data-loja-barra]') ?? null
    const medir = () => {
      const fim = topo.current?.getBoundingClientRect().bottom ?? 0
      raiz.current?.style.setProperty('--loja-topo', `${Math.max(0, Math.round(fim))}px`)
      raiz.current?.style.setProperty('--loja-base', `${Math.round(barra()?.getBoundingClientRect().height ?? 0)}px`)
    }
    medir()
    window.addEventListener('scroll', medir, { passive: true })
    window.addEventListener('resize', medir)
    const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
    if (obs && topo.current) obs.observe(topo.current)
    const b = barra()
    if (obs && b) obs.observe(b)
    return () => {
      window.removeEventListener('scroll', medir)
      window.removeEventListener('resize', medir)
      obs?.disconnect()
    }
  }, [modoCheckout, celular])

  const Painel = painel ? PAINEIS[painel]?.Componente : undefined

  return (
    <div ref={raiz} className="loja flex min-h-dvh flex-col">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-controle bg-loja-amarelo px-4 py-2 font-semibold text-loja-preto focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>
      {modoCheckout === 'etapas' ? (
        <TopoCheckout ref={topo} />
      ) : (
        <>
          <FaixaAvisos loja={loja} />
          <Cabecalho ref={topo} />
        </>
      )}
      <FaixaColaborador sigla={loja.sigla} />
      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none" data-loja={loja.sigla}>
        {children}
      </main>
      {!modoCheckout && <Rodape espacoBarra={celular} />}
      {celular && !modoCheckout && <BarraInferior />}
      {!modoCheckout && <BotaoWhatsApp acimaDaBarra={celular} />}
      {Painel && (
        <Suspense fallback={null}>
          <Painel fechar={fecharPainel} />
        </Suspense>
      )}
      {/* no modo checkout não há barra de baixo: os avisos descem até o pé da tela */}
      <AvisoCookies acimaDaBarra={celular && !modoCheckout} />
      <AvisoRapido acimaDaBarra={celular && !modoCheckout} />
    </div>
  )
}
