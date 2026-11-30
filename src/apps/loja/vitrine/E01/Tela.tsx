/*
  E01 · Confirmação de idade (prévias: smokehouse-ecommerce/design/figcraft/previas/E01_*).
  "Sim, tenho 18+" grava a confirmação (localStorage) e libera a loja; "Não" mostra o aviso e não libera.
  Teclado: S ou Enter = Sim; N ou Esc = Não.
*/
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BotaoLoja, logoBranco, TituloPincel } from '@/ui/loja'
import { useTamanho, type Tamanho } from '@/ui/useTamanho'
import { useTeclas } from '@/ui/useTeclas'
import { caminhoLoja } from '../../_moldura/caminhos'
import { CenaStickers, type PosicaoSticker } from '../../_moldura/CenaStickers'
import { useLoja } from '../../_moldura/contexto'

// posições das prévias do FigCraft (quadros 1440×900, 1180×820 e 390×844)
const CENA: Record<Tamanho, { quadro: [number, number]; stickers: PosicaoSticker[] }> = {
  computador: {
    quadro: [1440, 900],
    stickers: [
      { nome: 'fumaca', x: 90, y: 140, largura: 120 },
      { nome: 'narguile', x: -10, y: 330, largura: 125 },
      { nome: 'folha', x: 200, y: 560, largura: 100 },
      { nome: 'smiley', x: 135, y: 690, largura: 95 },
      { nome: 'nuvem', x: 1190, y: 30, largura: 200 },
      { nome: 'asterisco', x: 1250, y: 210, largura: 80 },
      { nome: 'cinzeiro', x: 1110, y: 540, largura: 125 },
      { nome: 'charuto', x: 1300, y: 440, largura: 140 },
      { nome: 'bloco', x: 1150, y: 720, largura: 145 },
    ],
  },
  tablet: {
    quadro: [1180, 820],
    stickers: [
      { nome: 'fumaca', x: 60, y: 120, largura: 110 },
      { nome: 'narguile', x: -10, y: 320, largura: 110 },
      { nome: 'smiley', x: 110, y: 620, largura: 90 },
      { nome: 'nuvem', x: 960, y: 30, largura: 170 },
      { nome: 'cinzeiro', x: 940, y: 500, largura: 115 },
      { nome: 'charuto', x: 1050, y: 330, largura: 120 },
    ],
  },
  celular: {
    quadro: [390, 844],
    stickers: [
      { nome: 'fumaca', x: 12, y: 40, largura: 92 },
      { nome: 'asterisco', x: 318, y: 60, largura: 52 },
      { nome: 'narguile', x: 4, y: 700, largura: 72 },
      { nome: 'cinzeiro', x: 290, y: 724, largura: 84 },
    ],
  },
}

export default function ConfirmacaoIdade() {
  const { confirmarIdade } = useLoja()
  const navegar = useNavigate()
  const local = useLocation()
  const tamanho = useTamanho()
  const [negado, setNegado] = useState(false)

  const sim = () => {
    confirmarIdade()
    // Na rota própria, volta para onde a pessoa ia (ou para a escolha da loja). Fora dela, a moldura
    // já troca esta tela pela que foi pedida, sem mudar a URL.
    if (local.pathname === caminhoLoja.idade) {
      const volta = (local.state as { volta?: string } | null)?.volta
      navegar(volta && volta.startsWith('/loja') ? volta : caminhoLoja.escolher(), { replace: true })
    }
  }
  const nao = () => setNegado(true)

  // Enter em cima de um botão fica com o navegador (Enter no "Não" responde Não)
  useTeclas({ S: sim, Enter: sim, N: nao, Esc: nao })

  const cena = CENA[tamanho]

  return (
    <section
      aria-labelledby="e01-titulo"
      className="loja-escuro relative grid min-h-dvh place-items-center overflow-hidden bg-loja-preto px-4 py-12 text-white"
      data-tela="E01"
    >
      <CenaStickers quadro={cena.quadro} stickers={cena.stickers} />
      <div className="relative z-10 grid w-full max-w-[640px] justify-items-center gap-5 text-center tablet:gap-6">
        <img src={logoBranco} alt="Smoke House Tabacaria" className="w-[200px] tablet:w-[240px] computador:w-[260px]" />
        {/* promover: tamanho "capa" (40/52/56) no TituloPincel; até lá, o tamanho vai com ! */}
        <TituloPincel como="h1" claro className="mt-2 leading-[1.05]! text-[40px]! tablet:text-[52px]! computador:text-[56px]!">
          <span id="e01-titulo">
            Você tem <em>18 anos</em>
            <br className="tablet:hidden" /> ou mais?
          </span>
        </TituloPincel>
        <p className="max-w-[330px] text-[15px] leading-snug text-white/85 tablet:max-w-none tablet:text-base">
          Este site vende produtos destinados exclusivamente a maiores de idade
        </p>
        <div className="mt-2 grid w-full gap-3 tablet:flex tablet:w-auto tablet:justify-center">
          <BotaoLoja variante="verde" tamanho="grande" onClick={sim} aria-keyshortcuts="S Enter" className="h-13! tablet:w-[200px]">
            Sim, tenho 18+
          </BotaoLoja>
          {/* promover: variante "contorno" sobre fundo preto no BotaoLoja; até lá, as cores vão com ! */}
          <BotaoLoja
            variante="contorno"
            tamanho="grande"
            onClick={nao}
            aria-keyshortcuts="N Escape"
            className="h-13! border! border-white/35! bg-transparent! font-semibold text-white! hover:bg-white/8! tablet:w-[200px]"
          >
            Não
          </BotaoLoja>
        </div>
        {negado && (
          <p role="alert" className="font-semibold text-[#ff7b7d]">
            Acesso não permitido para menores de 18 anos.
          </p>
        )}
        <p className="mt-1 max-w-[330px] text-xs leading-relaxed text-white/55 tablet:max-w-none tablet:text-[13px]">
          A venda de produtos fumígenos e bebidas alcoólicas a menores é proibida por lei
        </p>
      </div>
    </section>
  )
}
