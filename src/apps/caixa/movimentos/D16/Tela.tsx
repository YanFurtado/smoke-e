// D16 · DAVs emitidos: filtros Todos / Finalizados / Cancelados / Importados / Devolvidos com contagem,
// busca por número, cliente ou produto, período (começa hoje, data do servidor), tabela com todas as
// colunas sem rolagem lateral (cartões no celular), detalhe ao lado e o menu ⋯ (também no clique direito
// e na tecla Menu ou Shift+F10) com Reimpressão do cupom, WhatsApp, ticket de troca, importar no NFC-e e
// alterar forma de pagamento (e Cancelar, Troca e Devolução quando as telas D17, D18 e D19 existem).
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import { Aviso, Filtros, Icone, reais, Situacao, Tabela, type ColunaTabela } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { configAtual, imprimir, montarCupomDav } from '@/lib/dispositivos'
import { caminhoDaTela, FUSO_DA_LOJA, useConfirmar, useHoraServidor, useSessaoCaixa, useTeclasDaTela } from '@/apps/caixa/_moldura'
import { importarNoNfce, lerDetalhe, lerTicketTroca, listarDavs, type DavEmitido, type VendaDetalhe } from './banco'
import { Detalhe } from './Detalhe'
import { JanelaAlterarPagamento } from './JanelaAlterarPagamento'
import { JanelaWhatsapp } from './JanelaWhatsapp'
import { MenuAcoes } from './MenuAcoes'
import { BotaoPeriodo, type ValorPeriodo } from './Periodo'
import { acoesDoDav, cupomDoDetalhe, FILTROS, passaNoFiltro, semFormaParaTrocar, situacaoDoDav, type AcaoDav, type Filtro } from './regras'
import { montarTicketTroca } from './ticket'
import type { PropsJanelaVenda } from './tipos'

export type { PropsJanelaVenda } from './tipos'

// Janelas da Onda 2 (pdv-caixa): entram sozinhas quando a pasta existir, com a forma de PropsJanelaVenda.
type ModuloJanela = Record<string, ComponentType<PropsJanelaVenda>>
const d17 = Object.values(import.meta.glob<ModuloJanela>('../D17/index.ts', { eager: true }))[0]?.JanelaCancelarVenda
const d18 = Object.values(import.meta.glob<ModuloJanela>('../D18/index.ts', { eager: true }))[0]?.JanelaTroca
const d19 = Object.values(import.meta.glob<ModuloJanela>('../D19/index.ts', { eager: true }))[0]?.JanelaDevolucao
// N08 (pdv-fiscal): "Importar no NFC-e" importa o DAV e já emite a nota (N02/N07 se a SEFAZ não autorizar). Sem a pasta, fica o Sim/Não abaixo.
const n08 = Object.values(import.meta.glob<ModuloJanela>('../../fiscal/N08/index.ts', { eager: true }))[0]?.JanelaImportarDav
const JANELAS: Partial<Record<AcaoDav, ComponentType<PropsJanelaVenda>>> = {
  cancelar: d17,
  troca: d18,
  devolucao: d19,
  importar: n08,
  whatsapp: JanelaWhatsapp,
  alterar_pagamento: JanelaAlterarPagamento,
}
const TELAS = { cancelar: !!d17, troca: !!d18, devolucao: !!d19 }

export const RELEITURA_MS = 30_000
const dataIso = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DA_LOJA, year: 'numeric', month: '2-digit', day: '2-digit' })
const horaMin = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_LOJA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const mensagem = (e: unknown) => (e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo')
const numero6 = (n: number) => String(n).padStart(6, '0')

export default function DavsEmitidos() {
  const navegar = useNavigate()
  const sessao = useSessaoCaixa()
  const confirmar = useConfirmar()
  const hora = useHoraServidor()
  const lojaId = sessao.loja?.id ?? null
  const hoje = hora != null ? dataIso.format(new Date(hora)) : null

  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [texto, setTexto] = useState('')
  const [busca, setBusca] = useState('')
  const [periodo, setPeriodo] = useState<ValorPeriodo | null>(null)
  const [lista, setLista] = useState<DavEmitido[] | null>(null)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [selecionada, setSelecionada] = useState<string | null>(null)
  const [detalhe, setDetalhe] = useState<VendaDetalhe | null>(null)
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ ponto: { x: number; y: number }; dav: DavEmitido } | null>(null)
  const [janela, setJanela] = useState<{ acao: AcaoDav; vendaId: string } | null>(null)
  const [aviso, setAviso] = useState<{ tom: 'erro' | 'positivo'; texto: string } | null>(null)
  const refDetalhe = useRef<HTMLElement>(null)
  const refTabela = useRef<HTMLDivElement>(null)

  // Busca enquanto digita, com uma folga para não ir ao banco a cada tecla.
  useEffect(() => {
    const id = setTimeout(() => setBusca(texto), 250)
    return () => clearTimeout(id)
  }, [texto])

  const ler = useCallback(async () => {
    if (!lojaId) return
    try {
      const l = await listarDavs({ lojaId, de: periodo?.de, ate: periodo?.ate, busca })
      setLista(l)
      setErroLista(null)
    } catch (e) {
      setErroLista(mensagem(e))
    }
  }, [lojaId, periodo, busca])

  useEffect(() => {
    void ler()
    const id = setInterval(() => void ler(), RELEITURA_MS)
    const visivel = () => document.visibilityState === 'visible' && void ler()
    document.addEventListener('visibilitychange', visivel)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', visivel)
    }
  }, [ler])

  const visiveis = useMemo(() => (lista ?? []).filter((d) => passaNoFiltro(d, filtro)), [lista, filtro])
  const contagens = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f.id, (lista ?? []).filter((d) => passaNoFiltro(d, f.id)).length])), [lista])

  // A seleção fica no primeiro DAV da lista quando a escolhida some (filtro, busca, período).
  useEffect(() => {
    if (visiveis.length === 0) setSelecionada(null)
    else if (!selecionada || !visiveis.some((d) => d.id === selecionada)) setSelecionada(visiveis[0].id)
  }, [visiveis, selecionada])

  // Detalhe do DAV escolhido; resposta de um DAV que já não está escolhido é descartada.
  const [versaoDetalhe, setVersaoDetalhe] = useState(0)
  useEffect(() => {
    let vivo = true
    setDetalhe(null)
    setErroDetalhe(null)
    if (selecionada)
      lerDetalhe(selecionada)
        .then((v) => vivo && setDetalhe(v))
        .catch((e) => vivo && setErroDetalhe(mensagem(e)))
    return () => {
      vivo = false
    }
  }, [selecionada, versaoDetalhe])

  const davSelecionado = visiveis.find((d) => d.id === selecionada) ?? null

  function abrirMenuDaLinha(dav: DavEmitido) {
    const botao = document.querySelector<HTMLElement>(`[data-menu-dav="${dav.id}"]`)
    const r = botao?.getBoundingClientRect()
    setMenu({ dav, ponto: r ? { x: r.right, y: r.bottom } : { x: window.innerWidth / 2 + 132, y: window.innerHeight / 3 } })
  }

  function focarDetalhe() {
    refDetalhe.current?.focus({ preventScroll: true })
    refDetalhe.current?.scrollIntoView?.({ block: 'nearest' })
  }

  const voltar = () => navegar(caminhoDaTela('D02'))
  const nada = () => {}
  useTeclasDaTela([
    { tecla: '↑↓', rotulo: 'Escolher', acao: nada },
    { tecla: 'Enter', rotulo: 'Detalhe', acao: focarDetalhe },
    { tecla: 'Shift+F10', acao: () => davSelecionado && abrirMenuDaLinha(davSelecionado) },
    { tecla: 'ContextMenu', acao: () => davSelecionado && abrirMenuDaLinha(davSelecionado) },
    { tecla: 'Esc', rotulo: 'Voltar', acao: voltar },
  ])

  // Sempre do servidor: o detalhe em tela pode estar atrasado (DAV cancelado em outro terminal depois de aberto).
  async function detalheDe(dav: DavEmitido): Promise<VendaDetalhe | null> {
    try {
      return await lerDetalhe(dav.id)
    } catch (e) {
      setAviso({ tom: 'erro', texto: mensagem(e) })
      return null
    }
  }

  async function escolherAcao(acao: AcaoDav, dav: DavEmitido) {
    setMenu(null)
    setAviso(null)
    if (acao === 'reimpressao' || acao === 'ticket') {
      const v = await detalheDe(dav)
      if (!v) return
      // A lista pode estar atrasada: DAV cancelado em outro terminal não sai como cupom válido (valeria numa troca).
      if (v.situacao === 'cancelada') {
        setAviso({ tom: 'erro', texto: `DAV ${numero6(dav.numero)} está cancelado` })
        setVersaoDetalhe((n) => n + 1)
        void ler()
        return
      }
      try {
        const colunas = configAtual().colunas
        const loja = { fantasia: v.loja.nome_fantasia || v.loja.nome, linha: [v.loja.nome, [v.loja.cidade, v.loja.uf].filter(Boolean).join('-')].filter(Boolean).join(' · ') }
        const doc = acao === 'reimpressao' ? montarCupomDav(cupomDoDetalhe(v), { colunas }) : montarTicketTroca(await lerTicketTroca(dav.id), loja, { colunas })
        const r = await imprimir(doc)
        const ok = acao === 'reimpressao' ? `DAV ${numero6(dav.numero)} enviado para a impressora` : `Ticket T${dav.numero} enviado para a impressora`
        setAviso(r.aviso ? { tom: 'erro', texto: r.aviso } : { tom: 'positivo', texto: ok })
      } catch (e) {
        setAviso({ tom: 'erro', texto: mensagem(e) })
      }
      return
    }
    if (acao === 'importar' && !JANELAS.importar) {
      if (!sessao.terminal) {
        setAviso({ tom: 'erro', texto: 'Este aparelho não tem terminal para emitir a NFC-e' })
        return
      }
      const sim = await confirmar({
        titulo: 'Importar no NFC-e',
        pergunta: `Importar o DAV ${numero6(dav.numero)} no NFC-e?`,
        detalhe: `A nota sai neste terminal (${sessao.terminal.nome}), com o mesmo cliente, itens e pagamentos. O DAV passa a Importado.`,
        rotuloSim: 'Importar',
      })
      if (!sim) return
      try {
        await importarNoNfce(dav.id, sessao.terminal.id)
        setAviso({ tom: 'positivo', texto: `DAV ${numero6(dav.numero)} importado no NFC-e` })
        void ler()
        setVersaoDetalhe((n) => n + 1)
      } catch (e) {
        setAviso({ tom: 'erro', texto: mensagem(e) })
      }
      return
    }
    if (JANELAS[acao]) setJanela({ acao, vendaId: dav.id })
  }

  const colunas: ColunaTabela<DavEmitido>[] = [
    { id: 'numero', titulo: 'Número', largura: '72px', mono: true, principal: true, celula: (d) => numero6(d.numero) },
    { id: 'hora', titulo: 'Hora', largura: '48px', mono: true, celula: (d) => horaMin.format(new Date(d.finalizadaEm)) },
    { id: 'cliente', titulo: 'Cliente', largura: 'minmax(0,1.7fr)', celula: (d) => d.cliente ?? <span className="text-apagado">Não identificado</span> },
    { id: 'pagamento', titulo: 'Pagamento', largura: 'minmax(0,1fr)', celula: (d) => abreviarPagamento(d.pagamento) },
    { id: 'vendedor', titulo: 'Vendedor', largura: 'minmax(0,0.8fr)', celula: (d) => d.vendedor ?? '' },
    { id: 'desconto', titulo: 'Desconto', largura: '68px', alinhar: 'direita', mono: true, celula: (d) => <span className={d.desconto ? undefined : 'text-apagado'}>{reais(d.desconto, { simbolo: false })}</span> },
    { id: 'total', titulo: 'Total', largura: '80px', alinhar: 'direita', mono: true, celula: (d) => reais(d.total, { simbolo: false }) },
    {
      id: 'situacao',
      titulo: 'Situação',
      largura: '96px',
      celula: (d) => {
        const s = situacaoDoDav(d)
        return <Situacao tom={s.tom}>{s.texto}</Situacao>
      },
    },
    {
      id: 'menu',
      titulo: '',
      largura: '32px',
      alinhar: 'centro',
      celula: (d) => (
        <button
          type="button"
          data-menu-dav={d.id}
          aria-label={`Ações do DAV ${numero6(d.numero)}`}
          aria-haspopup="menu"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation()
            setSelecionada(d.id)
            const r = e.currentTarget.getBoundingClientRect()
            setMenu({ dav: d, ponto: { x: r.right, y: r.bottom } })
          }}
          className="inline-flex size-7 items-center justify-center rounded-tecla border border-transparent text-apagado hover:border-linha hover:bg-cartao"
        >
          <Icone nome="pontos" />
        </button>
      ),
    },
  ]

  const Janela = janela ? JANELAS[janela.acao] : undefined

  return (
    <div className="px-4 pt-4 pb-6 tablet:px-5 computador:px-6">
      <div className="flex flex-col gap-3 computador:flex-row computador:items-center computador:justify-between">
        <Filtros
          rotulo="Filtrar DAVs"
          opcoes={FILTROS.map((f) => ({ id: f.id, rotulo: f.rotulo, contagem: lista ? contagens[f.id] : undefined }))}
          ativo={filtro}
          aoMudar={(id) => setFiltro(id as Filtro)}
        />
        <div className="flex flex-col gap-3 tablet:flex-row computador:shrink-0">
          <label className="relative flex h-12 min-w-0 flex-1 items-center rounded-controle border border-linha-forte bg-cartao focus-within:border-app focus-within:ring-1 focus-within:ring-app tablet:max-w-[556px] computador:w-70">
            <Icone nome="busca" className="pointer-events-none absolute left-3.5 text-apagado" />
            <input
              type="search"
              aria-label="Buscar DAV"
              placeholder="Número, cliente ou produto"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="h-full w-full min-w-0 rounded-controle bg-transparent pl-10 pr-3 text-base text-tinta outline-none placeholder:text-apagado tablet:text-corpo"
            />
          </label>
          <BotaoPeriodo valor={periodo} hoje={hoje} aoMudar={setPeriodo} />
        </div>
      </div>

      {aviso && <Aviso tom={aviso.tom} titulo={aviso.texto} className="mt-3" />}
      {erroLista && <Aviso tom="erro" titulo={erroLista} className="mt-3" />}

      <div className="mt-4 grid grid-cols-1 gap-4 tablet:grid-cols-[minmax(0,1fr)_320px] computador:grid-cols-[minmax(0,1fr)_400px] computador:gap-4">
        <div
          ref={refTabela}
          className="min-w-0"
          onContextMenu={(e) => {
            const id = (e.target as Element).closest('[role="row"], [role="option"]')?.querySelector<HTMLElement>('[data-menu-dav]')?.dataset.menuDav
            const dav = id ? visiveis.find((d) => d.id === id) : davSelecionado
            if (!dav) return
            e.preventDefault()
            setSelecionada(dav.id)
            setMenu({ dav, ponto: { x: e.clientX + 264, y: e.clientY } })
          }}
        >
          {lista == null && !erroLista ? (
            <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Lendo os DAVs</p>
          ) : (
            <Tabela
              rotulo="DAVs emitidos"
              colunas={colunas}
              linhas={visiveis}
              chave={(d) => d.id}
              selecionada={selecionada}
              aoSelecionar={(k) => setSelecionada(k)}
              aoAbrir={() => focarDetalhe()}
              cartao={(d) => {
                const s = situacaoDoDav(d)
                return {
                  titulo: (
                    <>
                      <span className="font-mono">{numero6(d.numero)}</span> · {d.cliente ?? 'Não identificado'}
                    </>
                  ),
                  sub: [horaMin.format(new Date(d.finalizadaEm)), abreviarPagamento(d.pagamento), d.vendedor].filter(Boolean).join(' · '),
                  direita: reais(d.total, { simbolo: false }),
                  direitaSub: <Situacao tom={s.tom}>{s.texto}</Situacao>,
                }
              }}
              vazio={busca ? `Nenhum DAV com "${busca}" no período` : 'Nenhum DAV neste período'}
            />
          )}
        </div>
        <div className="min-w-0 tablet:sticky tablet:top-4 tablet:self-start">
          <h2 className="mb-2 text-destaque font-medium tablet:hidden">Detalhe da venda</h2>
          <Detalhe
            ref={refDetalhe}
            venda={detalhe}
            carregando={!!selecionada}
            erro={erroDetalhe}
            aoMenu={(ponto) => davSelecionado && setMenu({ dav: davSelecionado, ponto })}
            className="tablet:max-h-[calc(100dvh-236px)] tablet:overflow-y-auto"
          />
        </div>
      </div>

      {menu && (
        <MenuAcoes
          rotulo={`Ações do DAV ${numero6(menu.dav.numero)}`}
          itens={acoesDoDav(menu.dav, TELAS, { semFormaParaTrocar: detalhe?.id === menu.dav.id && semFormaParaTrocar(detalhe) })}
          ponto={menu.ponto}
          aoEscolher={(acao) => void escolherAcao(acao, menu.dav)}
          aoFechar={() => setMenu(null)}
        />
      )}
      {Janela && janela && (
        <Janela
          vendaId={janela.vendaId}
          aberta
          aoFechar={() => setJanela(null)}
          aoConcluir={(texto) => {
            if (texto) setAviso({ tom: 'positivo', texto })
            void ler()
            setVersaoDetalhe((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}

/** "Pix + Dinheiro + Débito" → "Pix + 2" (a coluna não rola de lado). */
export function abreviarPagamento(p: string | null): string {
  if (!p) return ''
  const partes = p.split(' + ')
  return partes.length > 1 ? `${partes[0]} + ${partes.length - 1}` : p
}
