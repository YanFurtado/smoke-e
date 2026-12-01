// H14 · Ficha do cliente a prazo (/host/financeiro/receber/<cliente_id>) · FI-01. Esc volta para a lista (H13).
// Cabeçalho com limite, em aberto, vencido e disponível; Cobrar no WhatsApp, Extrato e Limite e bloqueio
// (senha do administrador; limite abaixo do devido aceito com o aviso do banco). Abas Parcelas (multa e juros
// do banco, marcar e Dar baixa → H15), Compras a prazo e Pagamentos e recibos. Recibo e Desfazer baixa (H16)
// chegam na próxima onda: os botões já estão aqui e avisam.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ErroRpc, type ExtratoCliente } from '@/lib/rpc'
import { autorizacaoCancelada, temPermissao, useAutorizacao, useSessao } from '@/lib/sessao'
import { Abas, Aviso, BarraCelular, Botao, Quadro, cx, reais, useTamanho, useTeclas, type TomAviso } from '@/ui'
import { AbaCompras } from './AbaCompras'
import { AbaParcelas } from './AbaParcelas'
import { AbaRecibos } from './AbaRecibos'
import { carregarExtrato, carregarParcelas, carregarRecibos, salvarLimite, totalHoje } from './dados'
import { caminhoBaixa } from '../H15/regras'
import { JanelaCobrar, JanelaLimite, JanelaProdutos, LinkVoltar } from './Janelas'
import { pegarRecado } from './recado'
import {
  CAMINHO_H13,
  documentoFormatado,
  lojasDasParcelas,
  mensagemCobranca,
  numeroRecibo,
  resumoPrazo,
  telefoneFormatado,
  telefoneWhatsapp,
  TOTAL_DE_LOJAS,
  type AbaFicha,
  type FiltroParcelas,
  type Parcela,
  type ReciboLinha,
  type ResumoPrazo,
} from './regras'

type Mensagem = { tom: TomAviso; titulo: string; texto?: string }

const ABAS: { id: AbaFicha; rotulo: string; curto: string }[] = [
  { id: 'parcelas', rotulo: 'Parcelas', curto: 'Parcelas' },
  { id: 'compras', rotulo: 'Compras a prazo', curto: 'Compras' },
  { id: 'recibos', rotulo: 'Pagamentos e recibos', curto: 'Recibos' },
]
const ehAba = (v: string | null): v is AbaFicha => ABAS.some((a) => a.id === v)
const textoErro = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

export default function TelaFichaPrazo() {
  const { clienteId = '' } = useParams()
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? null
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const computador = tamanho === 'computador'
  const navegar = useNavigate()
  const local = useLocation()
  const [params, setParams] = useSearchParams()
  const aba: AbaFicha = ehAba(params.get('aba')) ? (params.get('aba') as AbaFicha) : 'parcelas'

  const [extrato, setExtrato] = useState<ExtratoCliente | null>(null)
  const [resumo, setResumo] = useState<ResumoPrazo | null>(null)
  const [parcelas, setParcelas] = useState<Record<FiltroParcelas, Parcela[]> | null>(null)
  const [recibos, setRecibos] = useState<ReciboLinha[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  const [filtro, setFiltro] = useState<FiltroParcelas>('aberto')
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [cursor, setCursor] = useState<string | null>(null)
  const [total, setTotal] = useState<{ ids: string; valor: number } | null>(null)
  const [reciboSel, setReciboSel] = useState<string | null>(null)
  const [produtosDe, setProdutosDe] = useState<string | null>(null)
  const [janela, setJanela] = useState<'limite' | 'cobrar' | null>(null)
  const [mensagem, setMensagem] = useState<Mensagem | null>(null)
  const aut = useAutorizacao({ lojaId })

  // Recado deixado pela H15 (Baixa feita. Recibo 0144). Lido no efeito, não na renderização: o React pode renderizar duas vezes.
  useEffect(() => {
    const r = pegarRecado(clienteId)
    if (r) setMensagem(r)
  }, [clienteId])

  const carregarTudo = useCallback(async () => {
    if (!lojaId || !clienteId) return
    setErro(null)
    try {
      const [e, p, r] = await Promise.all([carregarExtrato(clienteId), carregarParcelas(clienteId), carregarRecibos(clienteId)])
      if (!e.cliente) throw new ErroRpc('cliente_inexistente', 'Cliente não encontrado')
      setExtrato(e)
      setParcelas(p)
      setRecibos(r)
      setResumo(resumoPrazo(e))
      const fora = lojasDasParcelas(p.aberto, e, lojaId).deOutraLoja
      setMarcadas((m) => new Set([...m].filter((id) => p.aberto.some((x) => x.titulo_id === id) && !fora.has(id))))
      setCursor((c) => c ?? p.aberto[0]?.titulo_id ?? null)
      setReciboSel((s) => s ?? r[0]?.recibo_id ?? null)
    } catch (e) {
      setErro(textoErro(e))
    }
  }, [lojaId, clienteId])

  useEffect(() => {
    void carregarTudo()
  }, [carregarTudo, tentativa])

  // Total de hoje das parcelas marcadas: simular_baixa (multa e juros pelo banco).
  // Parcelas de outra loja não marcam: a baixa vale para a loja da sessão. Hoje nem parcelas_cliente nem o extrato trazem
  // loja_id (pedido ao pdv-banco), então quase sempre a loja é desconhecida e só vale o aviso "pode haver parcelas das duas lojas".
  const lojasParcelas = useMemo(() => lojasDasParcelas(parcelas?.aberto ?? [], extrato, lojaId), [parcelas, extrato, lojaId])
  const idsMarcadas = useMemo(() => [...marcadas].sort(), [marcadas])
  const chaveMarcadas = idsMarcadas.join(',')
  useEffect(() => {
    if (idsMarcadas.length === 0) return
    let vivo = true
    const t = setTimeout(() => {
      totalHoje(idsMarcadas)
        .then((valor) => vivo && setTotal({ ids: chaveMarcadas, valor }))
        .catch((e) => vivo && setMensagem({ tom: 'erro', titulo: 'Não foi possível calcular o total de hoje', texto: textoErro(e) }))
    }, 120)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [chaveMarcadas]) // eslint-disable-line react-hooks/exhaustive-deps
  const totalAtual = total && total.ids === chaveMarcadas ? total.valor : null

  const voltar = () => {
    if (local.key !== 'default') navegar(-1)
    else navegar(CAMINHO_H13)
  }
  useTeclas({
    Esc: voltar,
    // Enter = Dar baixa com parcelas marcadas (num botão focado, o Enter é do botão)
    Enter: (e) => (aba !== 'parcelas' || marcadas.size === 0 || e.target instanceof HTMLButtonElement ? false : darBaixa()),
  })

  const mudarAba = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (id === 'parcelas') n.delete('aba')
        else n.set('aba', id)
        return n
      },
      { replace: true },
    )

  const marcar = (id: string) =>
    setMarcadas((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const darBaixa = () => {
    if (marcadas.size === 0) return
    if (!temPermissao('financeiro.baixa')) {
      setMensagem({ tom: 'aviso', titulo: 'Sem permissão para dar baixa', texto: 'Peça a quem tem a função Dar baixa em parcelas (administrador, gerente ou faturista)' })
      return
    }
    navegar(caminhoBaixa(clienteId, idsMarcadas))
  }
  const verRecibo = (r: ReciboLinha) =>
    setMensagem({ tom: 'info', titulo: `Recibo ${numeroRecibo(r.numero)}`, texto: 'A impressão do recibo (H16) entra numa próxima etapa.' })
  const desfazer = (r: ReciboLinha) =>
    setMensagem({ tom: 'info', titulo: `Desfazer a baixa do recibo ${numeroRecibo(r.numero)}`, texto: 'Desfazer baixa (motivo e senha do administrador) entra junto com o recibo (H16).' })
  const verExtrato = () =>
    setMensagem({ tom: 'info', titulo: 'Extrato', texto: 'Imprimir, PDF, Excel e WhatsApp do extrato entram numa próxima etapa. As compras e parcelas estão na aba Compras a prazo.' })

  async function gravarLimite(limite: number, bloqueado: boolean) {
    if (!extrato) return
    try {
      const aviso = await aut.executar('clientes.limite_prazo', `Alterar o limite a prazo de ${extrato.cliente.nome}`, (tok) =>
        salvarLimite(extrato.cliente.id, limite, bloqueado, tok),
      )
      setJanela(null)
      setMensagem(
        aviso
          ? { tom: 'aviso', titulo: 'Limite salvo com aviso', texto: aviso }
          : { tom: 'positivo', titulo: `Limite de ${extrato.cliente.nome} salvo`, texto: `${reais(limite)}${bloqueado ? ' · bloqueado para o prazo' : ''}` },
      )
      await carregarTudo()
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      throw e
    }
  }

  function enviarWhatsapp(texto: string) {
    const tel = telefoneWhatsapp(extrato?.cliente.telefone)
    if (!tel) return
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer')
    setJanela(null)
  }

  const c = extrato?.cliente
  const linhaCliente = [documentoFormatado(c?.documento), telefoneFormatado(c?.telefone)].filter(Boolean).join(' · ')
  const compraProdutos = extrato?.compras.find((x) => x.venda_id === produtosDe) ?? null
  const nomeLoja = sessao?.loja.nome ?? 'Smoke House'
  // Sem ficha_prazo, o em aberto soma só o que o usuário enxerga: com uma loja só, o disponível pode estar maior que o real.
  const veTodasAsLojas = (sessao?.lojas.length ?? 0) >= TOTAL_DE_LOJAS
  const temMarcadas = aba === 'parcelas' && marcadas.size > 0
  const siglaDa = (id: string) => sessao?.lojas.find((l) => l.id === id)?.sigla ?? 'outra loja'
  const avisoDeLoja: Mensagem | null =
    lojasParcelas.deOutraLoja.size > 0
      ? {
          tom: 'aviso',
          titulo: `${lojasParcelas.deOutraLoja.size === 1 ? 'Uma parcela é' : `${lojasParcelas.deOutraLoja.size} parcelas são`} da loja ${lojasParcelas.outrasLojas.map(siglaDa).join(', ')}`,
          texto: `Dar baixa vale só para as parcelas da loja atual (${sessao?.loja.sigla ?? ''}). Troque de loja para dar baixa nas outras`,
        }
      : lojasParcelas.desconhecida && (sessao?.lojas.length ?? 0) > 1
        ? {
            tom: 'info',
            titulo: 'Pode haver parcelas das duas lojas',
            texto: 'A tela ainda não sabe de que loja é cada parcela. Marque parcelas de uma loja só: o banco recusa a baixa com lojas misturadas',
          }
        : null

  return (
    <div className={cx('flex flex-col gap-5', celular && temMarcadas && 'pb-[88px]')}>
      <div className="flex flex-col gap-1">
        {!celular && <LinkVoltar aoVoltar={voltar} mostrarTecla={computador} />}
        <div className={cx('flex gap-4', celular ? 'flex-col' : 'items-start justify-between')}>
          <div className="min-w-0">
            <h1 className="truncate text-pagina-celular font-normal text-tinta tablet:text-pagina">{c?.nome ?? (erro ? 'Ficha do cliente a prazo' : 'Carregando…')}</h1>
            {linhaCliente && <p className="text-celula text-secundario">{linhaCliente}</p>}
          </div>
          <div className={cx('gap-2', celular ? 'grid grid-cols-3' : 'flex shrink-0')}>
            <Botao icone={celular ? undefined : 'whats'} larguraTotal={celular} disabled={!extrato} onClick={() => setJanela('cobrar')}>
              {celular ? 'WhatsApp' : 'Cobrar no WhatsApp'}
            </Botao>
            <Botao icone={celular ? undefined : 'doc'} larguraTotal={celular} disabled={!extrato} onClick={verExtrato}>
              Extrato
            </Botao>
            <Botao icone={celular ? undefined : 'cadeado'} larguraTotal={celular} disabled={!extrato || !resumo} onClick={() => setJanela('limite')}>
              {celular ? 'Limite' : 'Limite e bloqueio'}
            </Botao>
          </div>
        </div>
      </div>

      {erro && (
        <Aviso
          tom="erro"
          titulo="Não foi possível carregar a ficha"
          acao={
            <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Aviso>
      )}

      <section aria-label="Resumo a prazo" className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-4">
        <Quadro
          rotulo="Limite"
          valor={resumo ? reais(resumo.limite) : '—'}
          nota={resumo?.bloqueado ? 'Bloqueado para o prazo' : resumo && resumo.limite <= 0 ? 'Não compra a prazo' : undefined}
        />
        <Quadro rotulo="Em aberto" valor={resumo ? reais(resumo.em_aberto) : '—'} />
        <Quadro rotulo="Vencido" tom={resumo && resumo.vencido > 0 ? 'erro' : 'normal'} valor={resumo ? reais(resumo.vencido) : '—'} />
        <Quadro
          rotulo="Disponível"
          valor={resumo ? reais(resumo.disponivel) : '—'}
          nota={resumo && !veTodasAsLojas ? 'Nas lojas que você vê' : undefined}
        />
      </section>

      {avisoDeLoja && (
        <Aviso tom={avisoDeLoja.tom} titulo={avisoDeLoja.titulo}>
          {avisoDeLoja.texto}
        </Aviso>
      )}

      {mensagem && (
        <Aviso
          tom={mensagem.tom}
          titulo={mensagem.titulo}
          acao={
            <Botao tamanho="compacto" onClick={() => setMensagem(null)}>
              Fechar
            </Botao>
          }
        >
          {mensagem.texto}
        </Aviso>
      )}

      <div className="flex flex-col gap-4">
        <Abas
          rotulo="Ficha do cliente"
          itens={ABAS.map((a) => ({ id: a.id, rotulo: celular ? a.curto : a.rotulo }))}
          ativa={aba}
          aoMudar={mudarAba}
          className="self-start"
        />
        {aba === 'parcelas' && (
          <AbaParcelas
            porFiltro={parcelas}
            filtro={filtro}
            aoFiltrar={setFiltro}
            marcadas={marcadas}
            aoMarcar={marcar}
            cursor={cursor}
            aoMoverCursor={setCursor}
            aoProdutos={setProdutosDe}
            aoDarBaixa={darBaixa}
            foraDaLoja={lojasParcelas.deOutraLoja}
          />
        )}
        {aba === 'compras' && <AbaCompras compras={extrato?.compras ?? null} />}
        {aba === 'recibos' && <AbaRecibos recibos={recibos} escolhido={reciboSel} aoEscolher={setReciboSel} aoRecibo={verRecibo} aoDesfazer={desfazer} />}
      </div>

      {temMarcadas && !celular && (
        <div className="sticky bottom-4 z-10 mt-auto flex items-center gap-6 rounded-cartao border border-linha bg-cartao px-5 py-3">
          <span className="text-corpo text-secundario">
            {marcadas.size} {marcadas.size === 1 ? 'parcela marcada' : 'parcelas marcadas'}
          </span>
          <span className="flex items-baseline gap-3">
            <span className="text-corpo text-secundario">Total hoje</span>
            <span className="font-mono text-janela font-medium text-tinta" data-testid="total-marcadas">
              {totalAtual != null ? reais(totalAtual) : '…'}
            </span>
          </span>
          <span className="flex-1" />
          <Botao variante="principal" tecla={computador ? 'Enter' : undefined} onClick={darBaixa}>
            Dar baixa
          </Botao>
        </div>
      )}
      {temMarcadas && celular && (
        <BarraCelular legenda={`${marcadas.size} ${marcadas.size === 1 ? 'parcela marcada' : 'parcelas marcadas'}`} valor={<span data-testid="total-marcadas">{totalAtual != null ? reais(totalAtual) : '…'}</span>}>
          <Botao variante="principal" onClick={darBaixa}>
            Dar baixa
          </Botao>
        </BarraCelular>
      )}

      <JanelaProdutos compra={compraProdutos} aoFechar={() => setProdutosDe(null)} />
      {extrato && resumo && (
        <JanelaLimite
          aberta={janela === 'limite'}
          nome={extrato.cliente.nome}
          limite={resumo.limite}
          bloqueado={resumo.bloqueado}
          emAberto={resumo.em_aberto}
          aoFechar={() => setJanela(null)}
          aoSalvar={gravarLimite}
        />
      )}
      {extrato && (
        <JanelaCobrar
          aberta={janela === 'cobrar'}
          nome={extrato.cliente.nome}
          telefone={telefoneWhatsapp(extrato.cliente.telefone)}
          mensagemInicial={mensagemCobranca(extrato, nomeLoja, (n) => reais(n))}
          aoFechar={() => setJanela(null)}
          aoEnviar={enviarWhatsapp}
        />
      )}
      {aut.janela}
    </div>
  )
}
