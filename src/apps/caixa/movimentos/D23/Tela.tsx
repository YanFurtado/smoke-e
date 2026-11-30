// D23 · Caixa fechado: "CAIXA FECHADO" grande, "Caixa de [usuário] · fechado às HH:MM · data" acima e o
// botão Abrir caixa (D01). Nada pode ser lançado: a busca fica desligada e nenhuma tecla da venda
// (F1 cliente, F3 pagamento, F6, F7, F8, F10, F11 menu com sangria, suprimento, troca, devolução e
// crédito) responde aqui. O banco também recusa tudo isso com o caixa fechado (código caixa_fechado).
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarraBusca, Botao } from '@/ui'
import { caminhoDaTela, nomeDoTerminal, useHoraServidor, useSessaoCaixa } from '@/apps/caixa/_moldura'
import { BotaoPequeno } from './BotaoPequeno'
import { dataCurta, linhaDoFechado, useSituacaoDoCaixa } from './situacao'

// Janela de Dicas: a do D24 quando existir; até lá, a provisória do D02 (tabela de teclas).
type PropsDicas = { aoFechar: () => void }
const carregarDicas =
  Object.values(import.meta.glob<{ default: ComponentType<PropsDicas> }>('../../venda/D24/Dicas.tsx'))[0] ??
  Object.values(import.meta.glob<{ default: ComponentType<PropsDicas> }>('../../venda/D02/DicasProvisoria.tsx'))[0]
const Dicas: ComponentType<PropsDicas> | null = carregarDicas ? lazy(carregarDicas) : null

export default function CaixaFechado() {
  const navegar = useNavigate()
  const sessao = useSessaoCaixa()
  const hora = useHoraServidor()
  const { situacao, ultimoFechado } = useSituacaoDoCaixa()
  const [dicasAberta, setDicasAberta] = useState(false)

  // Abriram o caixa (neste aparelho ou noutra aba): volta a vender.
  useEffect(() => {
    if (situacao === 'aberto') navegar(caminhoDaTela('D02'), { replace: true })
  }, [situacao, navegar])

  const abrirCaixa = () => navegar(caminhoDaTela('D01'))
  const linha = ultimoFechado
    ? linhaDoFechado(ultimoFechado)
    : [sessao.terminal && nomeDoTerminal(sessao.terminal.numero), hora != null && dataCurta(hora)].filter(Boolean).join(' · ')

  return (
    <div className="relative h-full min-h-[480px] px-4 pt-3 tablet:min-h-[520px] tablet:px-5 tablet:pt-4 computador:px-6">
      {/* Mesma barra do Caixa livre, desligada: com o caixa fechado nada é lançado. O ☰ (menu F11) não abre. */}
      <BarraBusca disabled aria-disabled value="" readOnly aoMenu={() => {}} className="opacity-70 [&_input]:cursor-not-allowed" />

      {Dicas && (
        <div className="mt-4 hidden justify-end tablet:flex">
          <BotaoPequeno icone="dica" onClick={() => setDicasAberta(true)}>
            Dicas
          </BotaoPequeno>
        </div>
      )}

      <div className="absolute inset-x-4 top-[calc(50%-24px)] -translate-y-1/2 text-center tablet:inset-x-5 tablet:top-[calc(50%-40px)] computador:inset-x-6">
        <p className="min-h-5 text-celula text-secundario tablet:text-corpo">{linha}</p>
        <h1 className="mt-3 text-livre-celular font-normal tracking-[-0.02em] whitespace-nowrap text-secundario tablet:mt-4 tablet:text-livre-tablet computador:text-livre">
          CAIXA FECHADO
        </h1>
        <Botao
          variante="principal"
          icone="cadeado"
          autoFocus
          onClick={abrirCaixa}
          className="mt-6 h-12 w-full tablet:mt-8 tablet:w-50"
        >
          Abrir caixa
        </Botao>
      </div>

      {Dicas && (
        <div className="absolute inset-x-4 bottom-4 tablet:hidden">
          <BotaoPequeno icone="dica" onClick={() => setDicasAberta(true)} largo>
            Dicas
          </BotaoPequeno>
        </div>
      )}

      {Dicas && dicasAberta && (
        <Suspense fallback={null}>
          <Dicas aoFechar={() => setDicasAberta(false)} />
        </Suspense>
      )}
    </div>
  )
}
