// D01 · Abrir caixa: a janela por cima de "CAIXA FECHADO", com o terminal e a data do servidor.
// Esc volta para o Caixa fechado (D23); aberto o caixa, vai para o Caixa livre (D02).
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { caminhoDaTela, formatarData, nomeDoTerminal, useHoraServidor } from '@/apps/caixa/_moldura'
import { formatarDataCurta } from './formato'
import { JanelaAbrirCaixa } from './JanelaAbrirCaixa'
import { useSituacaoCaixa } from './situacao'

export default function AbrirCaixa() {
  const navegar = useNavigate()
  const { situacao, info } = useSituacaoCaixa()
  const hora = useHoraServidor()
  const ms = hora ?? (info ? Date.parse(info.agora) : null)
  const terminal = info ? nomeDoTerminal(info.terminal.numero) : null

  // Caixa já aberto (por outra aba, ou acabou de abrir): não há o que abrir aqui.
  useEffect(() => {
    if (situacao === 'aberto') navegar(caminhoDaTela('D02'), { replace: true })
  }, [situacao, navegar])

  return (
    <div className="relative h-full min-h-[420px] px-4 tablet:px-5 computador:px-6">
      {/* No tablet e no computador a janela fica no meio da tela: o letreiro sobe e diminui para não ficar embaixo dela. */}
      <div className="pt-16 text-center tablet:pt-2 computador:pt-3">
        <p className="min-h-5 text-celula text-secundario tablet:text-corpo">
          <span className="tablet:hidden">{[terminal, ms != null && formatarDataCurta(ms)].filter(Boolean).join(' · ')}</span>
          <span className="max-tablet:hidden">{[terminal, ms != null && formatarData(ms)].filter(Boolean).join(' · ')}</span>
        </p>
        <h1 className="mt-2 text-livre-celular font-normal tracking-[-0.02em] whitespace-nowrap tablet:mt-0 computador:mt-1 computador:text-livre-tablet">
          CAIXA FECHADO
        </h1>
      </div>
      <JanelaAbrirCaixa
        aberta
        aoFechar={() => navegar(caminhoDaTela('D23'))}
        aoAbrir={() => navegar(caminhoDaTela('D02'), { replace: true })}
      />
    </div>
  )
}
