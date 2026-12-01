/*
  Topo da vitrine (referência: E03 no FigCraft do e-commerce).
  computador: faixa verde de avisos, barra preta (logo, loja, busca, Sou colaborador, Minha conta, Carrinho)
              e a barra de categorias.
  tablet:     igual, sem "Sou colaborador".
  celular:    logo, loja e ícones; a busca em linha própria; as categorias vão para a barra de baixo.
              Com o painel de busca aberto, o topo vira só a busca (voltar e campo), como na E06.
  O campo tem o "x" para limpar o texto dentro dele (todos os tamanhos), como nas prévias da E06.
*/
import { forwardRef, useEffect, useRef, type FormEvent } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { caminhoLoja } from './caminhos'
import { useLojaAtual } from './contexto'
import { hora } from './horario'
import { Icone } from '@/ui/Icone'
import { logoBranco } from '@/ui/loja'
import { listarPaineis } from './paineis'
import { registrarBusca } from '../vitrine/E06/recentes'
import type { LojaPublica } from './dados'
import { useTamanho, type Tamanho } from '@/ui/useTamanho'

const PAINEIS = listarPaineis()

export const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function avisosDaLoja(loja: LojaPublica): Array<[string, string]> {
  return [
    [`Entregamos em ${loja.cidade}`, loja.prazoEntrega],
    ['#PRIMEIRACOMPRA', '5% OFF na primeira compra'],
    ['Retire na loja', 'sem taxa de entrega'],
    [`Aberto até ${hora(loja.horario.semana[1])}`, 'de segunda a sábado'],
    [`${loja.nota} ★ no Google`, `${loja.avaliacoes} avaliações`],
    ['Tattoo Supply', 'para estúdios e tatuadores'],
    ['Venda proibida', 'para menores de 18 anos'],
  ]
}

/** Faixa verde que corre no alto da página (parada para quem pede menos movimento). Some no celular com a busca aberta. */
export function FaixaAvisos({ loja }: { loja: LojaPublica }) {
  const { painel } = useLojaAtual()
  const celular = useTamanho() === 'celular'
  const avisos = avisosDaLoja(loja)
  if (celular && painel === 'busca') return null
  const linha = (copia: boolean) => (
    <ul className="flex shrink-0 items-center gap-7 pr-7" aria-hidden={copia || undefined}>
      {avisos.map(([destaque, texto]) => (
        <li key={destaque} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="size-1.5 rounded-full bg-loja-amarelo" aria-hidden />
          <b className="font-bold text-loja-amarelo">{destaque}</b>
          <span className="text-white">{texto}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="loja-faixa h-8 overflow-hidden bg-loja-verde text-xs leading-8" role="region" aria-label="Avisos da loja">
      <div className="loja-faixa-trilho flex w-max">
        {linha(false)}
        {linha(true)}
      </div>
    </div>
  )
}

function PilulaLoja({ loja, compacta }: { loja: LojaPublica; compacta: boolean }) {
  return (
    <Link
      to={caminhoLoja.escolher(true)}
      className="flex shrink-0 items-center gap-2 rounded-full bg-white/8 py-1 pl-1.5 pr-3 transition-colors hover:bg-white/14"
      aria-label={`Comprando em ${loja.cidade}. Trocar de loja`}
      title="Trocar de loja"
    >
      <span className="grid h-6 min-w-8.5 place-items-center rounded-full bg-loja-verde-botao px-1.5 text-[10px] font-bold text-white">
        {loja.codigo}
      </span>
      <span className="flex flex-col leading-tight">
        <small className="text-[9px] text-white/70">Comprando em</small>
        <span className={`max-w-38 truncate font-semibold text-white ${compacta ? 'text-[11px]' : 'text-xs'}`}>{loja.cidade}</span>
      </span>
    </Link>
  )
}

interface PropsBusca {
  tamanho: Tamanho
  autoFocus?: boolean
  className?: string
}

function CampoBusca({ tamanho, autoFocus, className }: PropsBusca) {
  const { sigla, busca, definirBusca, painel, abrirPainel, fecharPainel } = useLojaAtual()
  const navegar = useNavigate()
  const campo = useRef<HTMLInputElement>(null)
  const temSugestoes = !!PAINEIS.busca

  useEffect(() => {
    if (autoFocus) campo.current?.focus()
  }, [autoFocus])

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    const texto = busca.trim()
    if (!texto) {
      campo.current?.focus()
      return
    }
    campo.current?.blur()
    fecharPainel()
    registrarBusca(texto) // digitada e enviada: entra nas buscas recentes
    navegar(caminhoLoja.busca(sigla, texto))
  }

  const dica =
    tamanho === 'computador' ? 'O que você procura? Seda, isqueiro, Tattoo Supply' : 'Seda, isqueiro, Tattoo Supply'

  return (
    <form role="search" onSubmit={enviar} className={`relative flex min-w-0 items-center ${className ?? ''}`}>
      <Icone nome="busca" tamanho={18} className="pointer-events-none absolute left-3 text-loja-apagado" />
      <input
        ref={campo}
        type="search"
        role={temSugestoes ? 'combobox' : undefined}
        enterKeyHint="search"
        autoComplete="off"
        aria-label="Buscar produtos"
        aria-autocomplete={temSugestoes ? 'list' : undefined}
        aria-haspopup={temSugestoes ? 'listbox' : undefined}
        aria-expanded={temSugestoes ? painel === 'busca' : undefined}
        aria-controls={temSugestoes ? 'loja-painel-busca' : undefined}
        placeholder={dica}
        value={busca}
        onChange={(e) => {
          definirBusca(e.target.value)
          if (temSugestoes) abrirPainel('busca')
        }}
        onFocus={() => temSugestoes && abrirPainel('busca')}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && painel === 'busca') {
            e.preventDefault()
            fecharPainel()
            campo.current?.blur()
          }
        }}
        className={`h-10 w-full min-w-0 rounded-controle border-[1.5px] border-transparent bg-white pl-10 text-base text-loja-texto outline-none placeholder:text-loja-apagado focus:border-loja-verde-botao tablet:text-sm [&::-webkit-search-cancel-button]:hidden ${
          busca ? 'pr-10' : 'pr-3'
        }`}
      />
      {!!busca && (
        <button
          type="button"
          aria-label="Limpar a busca"
          onClick={() => {
            definirBusca('')
            campo.current?.focus()
          }}
          className="absolute right-1 grid size-8 place-items-center rounded-full text-loja-apagado transition-colors hover:text-loja-texto"
        >
          <Icone nome="fechar" tamanho={16} />
        </button>
      )}
    </form>
  )
}

function AcaoTopo({
  icone,
  titulo,
  sub,
  aoClicar,
  para,
  contador,
  rotulo,
  expandido,
}: {
  icone: 'pessoas' | 'pessoa' | 'sacola'
  titulo: string
  sub: string
  aoClicar?: () => void
  para?: string
  contador?: number
  rotulo?: string
  expandido?: boolean
}) {
  const miolo = (
    <>
      <span className="relative">
        <Icone nome={icone} tamanho={20} />
        {!!contador && (
          <span className="absolute -right-2 -top-2 grid size-4 place-items-center rounded-full bg-loja-amarelo text-[10px] font-bold text-loja-preto">
            {contador > 99 ? '99' : contador}
          </span>
        )}
      </span>
      <span className="flex flex-col text-left leading-tight">
        <span className="text-xs font-semibold">{titulo}</span>
        <small className="text-[10px] text-white/70">{sub}</small>
      </span>
    </>
  )
  const classe = 'flex shrink-0 items-center gap-2.5 rounded-controle px-2 py-1.5 transition-colors hover:bg-white/8'
  return para ? (
    <Link to={para} className={classe} aria-label={rotulo}>
      {miolo}
    </Link>
  ) : (
    <button type="button" onClick={aoClicar} className={classe} aria-label={rotulo} aria-expanded={expandido}>
      {miolo}
    </button>
  )
}

function BotaoIcone({
  icone,
  rotulo,
  aoClicar,
  contador,
  expandido,
}: {
  icone: 'busca' | 'pessoa' | 'sacola' | 'seta-esquerda' | 'fechar'
  rotulo: string
  aoClicar: () => void
  contador?: number
  expandido?: boolean
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-label={rotulo}
      aria-expanded={expandido}
      className="relative grid size-10 shrink-0 place-items-center rounded-controle transition-colors hover:bg-white/8"
    >
      <Icone nome={icone} tamanho={22} />
      {!!contador && (
        <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-loja-amarelo text-[10px] font-bold text-loja-preto">
          {contador > 99 ? '99' : contador}
        </span>
      )}
    </button>
  )
}

function BarraCategorias() {
  const { sigla, categorias, painel, alternarPainel } = useLojaAtual()
  const aberto = painel === 'categorias'
  const classeLink = ({ isActive }: { isActive: boolean }) =>
    `relative flex h-11 items-center whitespace-nowrap text-[13px] font-medium transition-colors hover:text-loja-amarelo ${
      isActive ? 'after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-loja-amarelo' : ''
    }`
  return (
    <nav aria-label="Categorias" className="bg-loja-preto-2">
      <div className="flex items-center gap-5 overflow-x-auto px-5 computador:px-8 scrollbar-none">
        <button
          type="button"
          onClick={() => alternarPainel('categorias')}
          aria-expanded={aberto}
          aria-controls={PAINEIS.categorias ? 'loja-painel-categorias' : undefined}
          className={`flex h-11 shrink-0 items-center gap-2.5 bg-loja-verde-botao px-4 text-[13px] font-semibold text-white transition-colors hover:bg-loja-verde-escuro ${
            aberto ? 'shadow-[inset_0_-2px_0_var(--color-loja-amarelo)]' : ''
          }`}
        >
          <Icone nome={aberto ? 'fechar' : 'menu'} tamanho={16} />
          Todas categorias
        </button>
        {categorias.map((c) => (
          <NavLink key={c.id} to={caminhoLoja.categoria(sigla, c.slug)} className={classeLink}>
            {c.nome}
          </NavLink>
        ))}
        <NavLink to={caminhoLoja.ofertas(sigla)} className={(a) => `${classeLink(a)} text-loja-amarelo`}>
          Ofertas
        </NavLink>
      </div>
    </nav>
  )
}

export const Cabecalho = forwardRef<HTMLElement>(function Cabecalho(_, ref) {
  const { loja, sigla, carrinho, painel, abrirPainel, fecharPainel, alternarPainel, avisar } = useLojaAtual()
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const modoBusca = celular && painel === 'busca'
  const minhaConta = () => avisar('Minha conta chega numa próxima etapa. Seu pedido é confirmado pelo WhatsApp da loja.')
  const abrirCarrinho = () => alternarPainel('carrinho')

  return (
    <header ref={ref} className="loja-escuro sticky top-0 z-40 bg-loja-preto text-white">
      {modoBusca ? (
        <div className="flex h-18 items-center gap-2 px-2">
          <BotaoIcone icone="seta-esquerda" rotulo="Fechar a busca" aoClicar={fecharPainel} />
          <CampoBusca tamanho={tamanho} autoFocus className="flex-1" />
        </div>
      ) : (
        <>
          <div className="flex h-14 items-center gap-3 px-4 tablet:h-16 tablet:gap-4 tablet:px-5 computador:px-8">
            <Link to={caminhoLoja.inicio(sigla)} className="shrink-0" aria-label="Smoke House, início da loja">
              <img src={logoBranco} alt="" className="h-9.5 w-11 object-contain tablet:h-[42px] tablet:w-12" />
            </Link>
            <PilulaLoja loja={loja} compacta={celular} />
            {!celular && <CampoBusca tamanho={tamanho} className="w-82.5 computador:w-[420px]" />}
            <span className="flex-1" />
            {celular ? (
              <div className="-mr-2 flex items-center">
                <BotaoIcone icone="busca" rotulo="Buscar" aoClicar={() => abrirPainel('busca')} />
                <BotaoIcone icone="pessoa" rotulo="Minha conta" aoClicar={minhaConta} />
                <BotaoIcone
                  icone="sacola"
                  rotulo={`Carrinho, ${carrinho.quantidade} ${carrinho.quantidade === 1 ? 'item' : 'itens'}`}
                  aoClicar={abrirCarrinho}
                  contador={carrinho.quantidade}
                  expandido={painel === 'carrinho'}
                />
              </div>
            ) : (
              <div className="flex items-center gap-1 computador:gap-3">
                {tamanho === 'computador' && (
                  <AcaoTopo icone="pessoas" titulo="Sou colaborador" sub="Área do vendedor" para={caminhoLoja.colaborador} />
                )}
                <AcaoTopo icone="pessoa" titulo="Minha conta" sub="Entrar" aoClicar={minhaConta} />
                <AcaoTopo
                  icone="sacola"
                  titulo="Carrinho"
                  sub={reais(carrinho.subtotal)}
                  aoClicar={abrirCarrinho}
                  contador={carrinho.quantidade}
                  expandido={painel === 'carrinho'}
                  rotulo={`Carrinho, ${carrinho.quantidade} ${carrinho.quantidade === 1 ? 'item' : 'itens'}, ${reais(carrinho.subtotal)}`}
                />
              </div>
            )}
          </div>
          {celular && (
            <div className="px-4 pb-3">
              <CampoBusca tamanho={tamanho} />
            </div>
          )}
        </>
      )}
      {!celular && <BarraCategorias />}
    </header>
  )
})
