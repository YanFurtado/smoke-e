// D02 · Caixa livre: "CAIXA LIVRE" grande, relógio com segundos (hora do servidor) e, acima,
// "Operador nome · data". Dicas e Fechar caixa à direita. Barra de busca sem texto de exemplo.
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Aviso, BarraBusca, Tecla } from '@/ui'
import { abrirVenda, definirClienteVenda } from '@/lib/rpc'
import {
  caminhoDaTela,
  formatarData,
  formatarHora,
  useHoraServidor,
  useModoCaixa,
  useSessaoCaixa,
  useTeclasDaTela,
} from '@/apps/caixa/_moldura'
import { MenuPrincipal } from '@/apps/caixa/venda/D11'
import { avisoSemTela, ehMovimento, JanelasDeCliente, JanelasDeMovimento, useDesativadasPeloCaixa, type AcaoMenu, type AcaoMovimento } from '../D04/janelas'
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
  const modo = useModoCaixa()
  const [dicasAberta, setDicasAberta] = useState(false)
  const [menuAberto, setMenuAberto] = useState(false)
  const [clienteAberto, setClienteAberto] = useState(false)
  const [movimento, setMovimento] = useState<AcaoMovimento | null>(null)
  const local = useLocation()
  // a D04 volta para cá com a venda finalizada ("DAV 123 finalizado · troco R$ 10,00")
  const [aviso, setAviso] = useState<{ titulo: string; tom: 'aviso' | 'positivo'; texto?: string } | null>(() => {
    const vindo = local.state as { aviso?: string; tom?: 'aviso' | 'positivo'; texto?: string } | null
    return vindo?.aviso ? { titulo: vindo.aviso, tom: vindo.tom ?? 'positivo', texto: vindo.texto } : null
  })
  const desativadasPeloCaixa = useDesativadasPeloCaixa()
  const busca = useRef<HTMLInputElement>(null)
  const janelaAberta = dicasAberta || menuAberto || clienteAberto || movimento !== null

  // Ao fechar uma janela, o foco volta para a busca (não para o botão que abriu): o próximo produto
  // bipado cai no lugar certo. Roda depois de a janela devolver o foco ao que estava antes.
  const janelaAntes = useRef(false)
  useEffect(() => {
    if (janelaAntes.current && !janelaAberta) busca.current?.focus()
    janelaAntes.current = janelaAberta
  }, [janelaAberta])

  // Sem venda: F3 e F6 não abrem, F7 não abre venda nova com a atual vazia, F8 não tem para onde trocar,
  // F9 e F10 (D12) precisam de item. F1 (D13) põe o cliente numa venda nova e abre a D04; F11 e ☰ abrem o D11.
  const semAcaoAinda = () => {}
  const abrirMenu = () => setMenuAberto(true)
  const abrirCliente = () => setClienteAberto(true)

  const definirCliente = async (clienteId: string | null) => {
    if (!clienteId || !sessao.terminal) return // "Vender sem cliente" no Caixa livre: nada a gravar
    const vendaId = await abrirVenda({ p_terminal_id: sessao.terminal.id, p_tipo: modo })
    await definirClienteVenda({ p_venda_id: vendaId, p_cliente_id: clienteId })
    navegar(caminhoDaTela('D04'))
  }

  const SEM_VENDA: AcaoMenu[] = ['observacao', 'nova_venda', 'trocar_venda', 'alterar_valor', 'cancelar_cupom']
  const escolherNoMenu = (acao: AcaoMenu) => {
    setMenuAberto(false)
    if (acao === 'identificar_cliente') abrirCliente()
    else if (ehMovimento(acao)) setMovimento(acao)
    else setAviso({ titulo: avisoSemTela(acao), tom: 'aviso' })
  }

  useTeclasDaTela([
    { tecla: 'F1', rotulo: 'Cliente', acao: abrirCliente },
    { tecla: 'F3', rotulo: 'Pagamento', acao: semAcaoAinda },
    { tecla: 'F6', rotulo: 'Cancelar cupom', acao: semAcaoAinda },
    { tecla: 'F7', rotulo: 'Nova venda', acao: semAcaoAinda },
    { tecla: 'F8', rotulo: 'Trocar venda', acao: semAcaoAinda },
    { tecla: 'F9', acao: semAcaoAinda },
    { tecla: 'F10', rotulo: 'Alterar valor', acao: semAcaoAinda },
    { tecla: 'F11', rotulo: 'Menu', acao: abrirMenu },
    ...(aviso ? [{ tecla: 'Esc', acao: () => (setAviso(null), busca.current?.focus()) }] : []),
  ])

  const fecharCaixa = () => navegar(caminhoDaTela('D22'))

  return (
    <div className="relative h-full min-h-[480px] px-4 pt-3 tablet:min-h-[520px] tablet:px-5 tablet:pt-4 computador:px-6">
      <BarraBusca ref={busca} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} aoMenu={abrirMenu} />
      {aviso && (
        <Aviso
          tom={aviso.tom}
          titulo={aviso.titulo}
          className="relative z-10 mt-3"
          acao={
            <button type="button" onClick={() => setAviso(null)} className="inline-flex items-center gap-1.5 text-celula text-secundario">
              <Tecla>Esc</Tecla>
              <span className="sr-only tablet:not-sr-only">Voltar</span>
            </button>
          }
        >
          {aviso.texto}
        </Aviso>
      )}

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

      <MenuPrincipal
        aberta={menuAberto}
        aoFechar={() => setMenuAberto(false)}
        aoEscolher={escolherNoMenu}
        desativadas={[...desativadasPeloCaixa, ...SEM_VENDA]}
      />
      <JanelasDeMovimento
        acao={movimento}
        aoFechar={() => setMovimento(null)}
        aoAvisar={(titulo) => setAviso({ titulo, tom: 'positivo' })}
      />
      <JanelasDeCliente aberta={clienteAberto} aoFechar={() => setClienteAberto(false)} definir={definirCliente} />

      {dicasAberta && (
        <Suspense fallback={null}>
          <Dicas aoFechar={() => setDicasAberta(false)} />
        </Suspense>
      )}
    </div>
  )
}
