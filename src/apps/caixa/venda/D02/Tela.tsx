// D02 · Caixa livre: "CAIXA LIVRE" grande, relógio com segundos (hora do servidor) e, acima,
// "Operador nome · data". Dicas e Fechar caixa à direita. Barra de busca sem texto de exemplo.
import { lazy, Suspense, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  caminhoDaTela,
  formatarData,
  formatarHora,
  IconeBusca,
  IconeCadeado,
  IconeDica,
  IconeMenu,
  useHoraServidor,
  useSessaoCaixa,
  useTeclasDaTela,
} from '@/apps/caixa/_moldura'
import { BotaoPequeno } from './BotaoPequeno'
import DicasProvisoria from './DicasProvisoria'

// Janela de Dicas do D24, quando existir (default export, props { aoFechar }).
type PropsDicas = { aoFechar: () => void }
const dicasD24 = Object.values(import.meta.glob<{ default: ComponentType<PropsDicas> }>('../D24/Dicas.tsx'))[0]
const Dicas: ComponentType<PropsDicas> = dicasD24 ? lazy(dicasD24) : DicasProvisoria

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--cor-app)'

export default function CaixaLivre() {
  const sessao = useSessaoCaixa()
  const hora = useHoraServidor()
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [dicasAberta, setDicasAberta] = useState(false)

  // As ações chegam com os cartões seguintes: F1 Cliente (D13), F3 e F6 sem venda não abrem,
  // F7 não abre venda nova com a atual vazia, F9 Observação, F10 (D12), F11 Menu (D11).
  const semAcaoAinda = () => {}
  const abrirMenu = semAcaoAinda
  useTeclasDaTela([
    { tecla: 'F1', rotulo: 'Cliente', acao: semAcaoAinda },
    { tecla: 'F3', rotulo: 'Pagamento', acao: semAcaoAinda },
    { tecla: 'F6', rotulo: 'Cancelar cupom', acao: semAcaoAinda },
    { tecla: 'F7', rotulo: 'Nova venda', acao: semAcaoAinda },
    { tecla: 'F8', rotulo: 'Trocar venda', acao: semAcaoAinda },
    { tecla: 'F9', acao: semAcaoAinda },
    { tecla: 'F10', rotulo: 'Alterar valor', acao: semAcaoAinda },
    { tecla: 'F11', rotulo: 'Menu', acao: abrirMenu },
  ])

  const fecharCaixa = () => navegar(caminhoDaTela('D22'))

  return (
    <div className="relative h-full min-h-[480px] px-4 pt-3 md:min-h-[520px] md:px-5 md:pt-4 xl:px-6">
      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 cursor-text items-center gap-2 rounded-lg bg-(--cartao) px-3 text-(--apagado) ring-1 ring-inset ring-(--linha) focus-within:ring-2 focus-within:ring-(--cor-app) md:h-12">
          <IconeBusca />
          <input
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Buscar produto"
            autoComplete="off"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-[18px] leading-6 text-(--texto) outline-none"
          />
        </label>
        <button
          type="button"
          onClick={abrirMenu}
          aria-label="Menu principal"
          className={`grid size-11 shrink-0 place-items-center rounded-lg bg-(--cartao) text-(--texto-2) ring-1 ring-inset ring-(--linha) transition-colors duration-150 hover:bg-(--campo) md:size-12 ${FOCO}`}
        >
          <IconeMenu tamanho={18} />
        </button>
      </div>

      <div className="mt-4 hidden justify-end gap-2 md:flex">
        <BotaoPequeno icone={<IconeDica />} onClick={() => setDicasAberta(true)}>
          Dicas
        </BotaoPequeno>
        <BotaoPequeno icone={<IconeCadeado />} onClick={fecharCaixa}>
          Fechar caixa
        </BotaoPequeno>
      </div>

      <div className="pointer-events-none absolute inset-x-4 top-[calc(50%-36px)] -translate-y-1/2 text-center md:top-[calc(50%-18px)] xl:top-[calc(50%-10px)]">
        <p className="text-[13px] leading-5 text-(--texto-2) md:text-[14px]">
          Operador {sessao.usuario.nome}
          {hora != null && ` · ${formatarData(hora)}`}
        </p>
        <h1 className="mt-4 text-[44px] leading-[56px] font-medium tracking-[-0.02em] whitespace-nowrap md:text-[72px] md:leading-[88px] xl:text-[88px] xl:leading-[104px]">
          CAIXA LIVRE
        </h1>
        <p className="mono mt-5 text-[24px] leading-10 text-(--texto-2) md:mt-6 md:text-[32px]">
          {hora != null ? <time dateTime={new Date(hora).toISOString()}>{formatarHora(hora)}</time> : '--:--:--'}
        </p>
      </div>

      <div className="absolute inset-x-4 bottom-4 grid grid-cols-2 gap-2 md:hidden">
        <BotaoPequeno icone={<IconeDica />} onClick={() => setDicasAberta(true)} largo>
          Dicas
        </BotaoPequeno>
        <BotaoPequeno icone={<IconeCadeado />} onClick={fecharCaixa} largo>
          Fechar caixa
        </BotaoPequeno>
      </div>

      {dicasAberta && (
        <Suspense fallback={null}>
          <Dicas aoFechar={() => setDicasAberta(false)} />
        </Suspense>
      )}
    </div>
  )
}
