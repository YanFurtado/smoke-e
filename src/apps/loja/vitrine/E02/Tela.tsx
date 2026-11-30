/*
  E02 · Escolha da loja (prévias: smokehouse-ecommerce/design/figcraft/previas/E02_*).
  Dois cartões (LEM e PNZ) com nota do Google, uma linha sobre a loja, endereço e o horário de agora.
  Escolher grava a loja (localStorage) e abre o início dela (/loja/<sigla>).
  Com uma loja salva, /loja vai direto para ela; /loja?trocar=1 mostra a escolha e Esc volta para a loja atual.
*/
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { BotaoLoja, logoBranco, TituloPincel } from '@/ui/loja'
import { useTamanho, type Tamanho } from '@/ui/useTamanho'
import { useTeclas } from '@/ui/useTeclas'
import { caminhoLoja } from '../../_moldura/caminhos'
import { CenaStickers, type PosicaoSticker } from '../../_moldura/CenaStickers'
import { useLoja } from '../../_moldura/contexto'
import { CartaoLoja } from './CartaoLoja'

const CENA: Record<Tamanho, { quadro: [number, number]; stickers: PosicaoSticker[] }> = {
  computador: {
    quadro: [1440, 900],
    stickers: [
      { nome: 'trevo', x: 190, y: 80, largura: 110 },
      { nome: 'cinzeiro', x: 90, y: 260, largura: 130 },
      { nome: 'bolsa', x: 150, y: 480, largura: 120 },
      { nome: 'narguile', x: -10, y: 590, largura: 120 },
      { nome: 'asterisco', x: 1090, y: 80, largura: 72 },
      { nome: 'charuto', x: 1330, y: 160, largura: 120 },
      { nome: 'folha', x: 1190, y: 380, largura: 100 },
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

export default function EscolhaDaLoja() {
  const { lojas, lojasCarregando, lojasErro, recarregarLojas, siglaSalva, escolherLoja } = useLoja()
  const [params] = useSearchParams()
  const trocar = params.get('trocar') === '1'
  const navegar = useNavigate()
  const tamanho = useTamanho()
  const lojaAtual = siglaSalva ? lojas.find((l) => l.sigla === siglaSalva) : undefined

  // Esc fecha a troca e volta para a loja de antes
  useTeclas(
    {
      Esc: () => {
        if (siglaSalva) navegar(caminhoLoja.inicio(siglaSalva))
      },
    },
    { ativo: trocar && !!siglaSalva },
  )

  if (siglaSalva && !trocar) return <Navigate to={caminhoLoja.inicio(siglaSalva)} replace />

  const cena = CENA[tamanho]
  const destaque = siglaSalva ?? lojas[0]?.sigla

  return (
    <section
      aria-labelledby="e02-titulo"
      className="loja-escuro relative min-h-dvh overflow-hidden bg-loja-preto px-4 pb-10 pt-7 text-white tablet:pt-12 computador:pt-[110px]"
      data-tela="E02"
    >
      <CenaStickers quadro={cena.quadro} stickers={cena.stickers} />
      <div className="relative z-10 mx-auto grid max-w-[824px] justify-items-center text-center">
        <img src={logoBranco} alt="Smoke House Tabacaria" className="w-[130px] tablet:w-[160px] computador:w-[170px]" />
        {/* promover: tamanho "capa" no TituloPincel (34/50/52 aqui); até lá, o tamanho vai com ! */}
        <TituloPincel como="h1" claro className="mt-4 text-[34px]! tablet:mt-8 tablet:text-[50px]! computador:text-[52px]!">
          <span id="e02-titulo">
            Escolha a sua <em>loja</em>
          </span>
        </TituloPincel>
        <p className="mt-3 max-w-[326px] text-sm leading-snug text-white/85 tablet:mt-4 tablet:max-w-none tablet:text-base">
          O estoque, os preços e a entrega mudam conforme a cidade
        </p>

        <div className="mt-6 grid w-full gap-3 tablet:mt-12 tablet:grid-cols-2 tablet:gap-6 computador:mt-[50px]" aria-busy={lojasCarregando}>
          {lojasCarregando &&
            [0, 1].map((i) => <div key={i} className="h-[242px] animate-pulse rounded-[16px] border border-white/10 bg-loja-preto-2" aria-hidden />)}
          {!lojasCarregando &&
            lojas.map((l) => <CartaoLoja key={l.sigla} loja={l} destaque={l.sigla === destaque} aoEscolher={() => escolherLoja(l.sigla)} />)}
        </div>

        {lojasErro && (
          <div role="alert" className="mt-6 grid justify-items-center gap-3">
            <p className="text-white/85">{lojasErro} Confira a internet e tente de novo.</p>
            <BotaoLoja variante="verde" onClick={recarregarLojas}>
              Tentar de novo
            </BotaoLoja>
          </div>
        )}

        {trocar && lojaAtual ? (
          <Link
            to={caminhoLoja.inicio(lojaAtual.sigla)}
            className="mt-6 text-[13px] text-white/70 underline decoration-white/30 underline-offset-4 hover:text-white tablet:mt-10"
          >
            Continuar comprando em {lojaAtual.cidade}
          </Link>
        ) : (
          <p className="mt-5 text-xs text-white/55 tablet:mt-12 tablet:text-[13px]">Dá para trocar de loja depois, no topo do site</p>
        )}
      </div>
    </section>
  )
}
