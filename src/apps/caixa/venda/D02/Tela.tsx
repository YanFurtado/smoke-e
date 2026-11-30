// D02 · Caixa livre: "CAIXA LIVRE" grande, relógio com segundos (hora do servidor) e, acima,
// "Operador nome · data". Dicas e Fechar caixa à direita. Barra de busca sem texto de exemplo.
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarraBusca } from '@/ui'
import {
  caminhoDaTela,
  formatarData,
  formatarHora,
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

export default function CaixaLivre() {
  const sessao = useSessaoCaixa()
  const hora = useHoraServidor()
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [dicasAberta, setDicasAberta] = useState(false)
  const busca = useRef<HTMLInputElement>(null)

  // Ao fechar uma janela, o foco volta para a busca (não para o botão que abriu): o próximo produto
  // bipado cai no lugar certo. Roda depois de a janela devolver o foco ao que estava antes.
  const dicasAntes = useRef(false)
  useEffect(() => {
    if (dicasAntes.current && !dicasAberta) busca.current?.focus()
    dicasAntes.current = dicasAberta
  }, [dicasAberta])

  // As ações chegam com os cartões seguintes: F1 Cliente (D13), F3 e F6 sem venda não abrem,
  // F7 não abre venda nova com a atual vazia, F8 Trocar venda (D04), F9 Observação, F10 (D12), F11 Menu (D11).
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
    <div className="relative h-full min-h-[480px] px-4 pt-3 tablet:min-h-[520px] tablet:px-5 tablet:pt-4 computador:px-6">
      <BarraBusca ref={busca} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} aoMenu={abrirMenu} />

      <div className="mt-4 hidden justify-end gap-2 tablet:flex">
        <BotaoPequeno icone="dica" onClick={() => setDicasAberta(true)}>
          Dicas
        </BotaoPequeno>
        <BotaoPequeno icone="cadeado" onClick={fecharCaixa}>
          Fechar caixa
        </BotaoPequeno>
      </div>

      <div className="pointer-events-none absolute inset-x-4 top-[calc(50%-36px)] -translate-y-1/2 text-center tablet:top-[calc(50%-18px)] computador:top-[calc(50%-10px)]">
        <p className="min-h-5 text-celula text-secundario tablet:text-corpo">
          {[sessao.usuario && `Operador ${sessao.usuario.nome}`, hora != null && formatarData(hora)].filter(Boolean).join(' · ')}
        </p>
        <h1 className="mt-4 text-livre-celular font-medium tracking-[-0.02em] whitespace-nowrap tablet:text-livre-tablet computador:text-livre">
          CAIXA LIVRE
        </h1>
        <p className="mt-5 font-mono text-[24px] leading-10 text-secundario tablet:mt-6 tablet:text-[32px]">
          {hora != null ? <time dateTime={new Date(hora).toISOString()}>{formatarHora(hora)}</time> : '--:--:--'}
        </p>
      </div>

      <div className="absolute inset-x-4 bottom-4 grid grid-cols-2 gap-2 tablet:hidden">
        <BotaoPequeno icone="dica" onClick={() => setDicasAberta(true)} largo>
          Dicas
        </BotaoPequeno>
        <BotaoPequeno icone="cadeado" onClick={fecharCaixa} largo>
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
