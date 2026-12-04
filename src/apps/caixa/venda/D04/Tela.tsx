// D04 · Venda em andamento (VE-03 cupom e quantidade, VE-04 vendas simultâneas F7/F8).
// Cupom à esquerda (item, cadastro, descrição; sem código de barras), último item destacado; barra de vendas
// acima do cupom; à direita a busca com ☰, Último item com foto, Qtde itens e o TOTAL grande; Formas de
// pagamento (F3) e Cancelar cupom (F6). A venda vive no servidor: cada item é gravado (lancar_item reserva
// a frente) e a tela relê pelo tempo real do canal da loja.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Aviso, BarraBusca, BarraCelular, BlocoTotal, Botao, CupomTela, cx, numeroItem, reais, Tecla } from '@/ui'
import { focarComTextoSelecionado, useLeitorCodigo } from '@/lib/dispositivos'
import { definirClienteVenda, ErroRpc } from '@/lib/rpc'
import { caminhoDaTela, useConfirmar, useModoCaixa, useSessaoCaixa, useTeclasDaTela } from '@/apps/caixa/_moldura'
import * as banco from './banco'
import type { ProdutoBuscado } from './banco'
import { BarraVendas, textoItens } from './BarraVendas'
import { BuscaProduto, type ProdutoBusca } from '@/apps/caixa/venda/D03'
import { MenuPrincipal } from '@/apps/caixa/venda/D11'
import { FaixaEstoqueBaixo } from '@/apps/caixa/venda/D04b'
import { ProdutoSemEstoque, type ProdutoParaAviso } from '@/apps/caixa/venda/D05'
import { JanelaDesfazerTroca } from '@/apps/caixa/movimentos/D18'
import { AlterarValor, Observacao, type ItemDoCupom } from '@/apps/caixa/venda/D12'
import { FormasPagamento } from '@/apps/caixa/venda/D07'
import { PreviaCupom, type ResultadoDaPrevia } from '@/apps/caixa/venda/D10'
import { CancelarD06, NfceFiscal, type ComoFechouEmissao, type ItemParaCancelar, type NfceEmitidaD04, type ProximaNfce, type RetomadaNfce } from './encaixes'
import { avisoSemTela, ehMovimento, JanelasDeCliente, JanelasDeMovimento, useDesativadasPeloCaixa, type AcaoMenu, type AcaoMovimento } from './janelas'
import { interpretarEntrada, produtoExato } from './entrada'
import { UltimoItem, type DadosUltimoItem } from './UltimoItem'
import { useVendasDoTerminal } from './vendas'

export const MAXIMO_VENDAS = 4


type EstadoAviso = { titulo: string; texto?: string; tom: 'erro' | 'aviso' | 'positivo' } | null

const mensagemDe = (e: unknown) =>
  e instanceof ErroRpc || e instanceof Error ? e.message : 'Erro no servidor. Tente de novo'

export default function VendaEmAndamento() {
  const sessao = useSessaoCaixa()
  const modo = useModoCaixa()
  const navegar = useNavigate()
  const local = useLocation()
  const confirmar = useConfirmar()
  const lojaId = sessao.loja?.id ?? null
  const terminal = useMemo(
    () => (sessao.terminal ? { id: sessao.terminal.id, nome: sessao.terminal.nome } : null),
    [sessao.terminal],
  )
  const { vendas, atual, detalhe, selecionar, recarregar, garantirVenda } = useVendasDoTerminal({
    lojaId,
    terminal,
    usuario: sessao.usuario?.nome ?? '',
    modo,
  })

  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState<EstadoAviso>(null)
  const [busca, setBusca] = useState<{ termo: string; selecionar?: boolean } | null>(null)
  const [cancelando, setCancelando] = useState<ItemParaCancelar | null>(null)
  const [menuAberto, setMenuAberto] = useState(false)
  const [clienteAberto, setClienteAberto] = useState(false)
  const [alterandoValor, setAlterandoValor] = useState(false) // F10 (D12)
  // F6 sem item e com Crédito de troca (D18): o Sim/Não é da venda em que abriu; trocou a venda por baixo, fecha
  const [desfazerTrocaVendaId, setDesfazerTrocaVendaId] = useState<string | null>(null)
  const desfazendoTroca = desfazerTrocaVendaId !== null
  const [observando, setObservando] = useState(false) // F9 (D12)
  // D05: produto recusado por falta de estoque na frente (o produto não entrou na venda)
  const [semEstoque, setSemEstoque] = useState<{ produto: ProdutoParaAviso; mensagem: string; retorno: 'barra' | 'busca' } | null>(null)
  // F3 (D07): a janela é de uma venda só (o id em que abriu). Trocou a venda por baixo, fecha.
  const [pagamentoVendaId, setPagamentoVendaId] = useState<string | null>(null)
  const pagamentoAberto = pagamentoVendaId !== null
  // finalizar_venda no ar: mesmo que a janela feche, a tela espera a resposta (aviso, cupom) antes de voltar ao Caixa livre
  const [finalizandoPagamento, setFinalizandoPagamento] = useState(false)
  // D10: o DAV acabou de fechar e a pré-visualização do cupom está na tela (Enter imprime, Esc volta). `msg` e `problemas` são o aviso
  // da venda (número, troco, gaveta) que acompanha a volta ao Caixa livre.
  const [previa, setPrevia] = useState<{ vendaId: string; msg: string; problemas: string[] } | null>(null)
  // N01/N02 (modo NFC-e): a emissão da NFC-e abre no lugar da D10. `troco` acompanha o aviso final; a venda fica "aguardando autorização"
  // até o banco dizer autorizada ou contingência (ou ser abandonada pela N07).
  const nfce = modo === 'nfce' ? NfceFiscal : null
  const [emitindo, setEmitindo] = useState<(RetomadaNfce & { troco: number; problemas: string[] }) | null>(null)
  const emitida = useRef<NfceEmitidaD04 | null>(null)
  const [versaoNfce, setVersaoNfce] = useState(0) // muda a cada venda fechada ou janela de emissão fechada: a faixa e a próxima NFC-e relêem
  const [proximaNfce, setProximaNfce] = useState<ProximaNfce | null>(null)
  // mensagem da venda finalizada que acompanha a volta ao Caixa livre
  const avisoFinal = useRef<{ aviso: string; tom: 'positivo' | 'aviso'; texto?: string } | null>(null)
  const [movimento, setMovimento] = useState<AcaoMovimento | null>(null)
  const desativadasPeloCaixa = useDesativadasPeloCaixa()
  const [ocupado, setOcupado] = useState(0)
  // P14 (D04b): a faixa "<produto> ficou com N na frente · mínimo M" acima do total; some na próxima leitura.
  const [alertaEstoque, setAlertaEstoque] = useState<string | null>(null)
  // foto e marca dos produtos do cupom (venda_detalhe não traz): da busca que lançou, ou relida pelo cadastro
  const [produtos, setProdutos] = useState<Record<string, Pick<ProdutoBusca, 'foto_path' | 'marca'> | null>>({})
  const campo = useRef<HTMLInputElement>(null)
  const fila = useRef<Promise<unknown>>(Promise.resolve())

  const janelaAberta =
    busca !== null ||
    cancelando !== null ||
    menuAberto ||
    clienteAberto ||
    movimento !== null ||
    pagamentoAberto ||
    finalizandoPagamento ||
    previa !== null ||
    emitindo !== null ||
    semEstoque !== null ||
    alterandoValor ||
    observando ||
    desfazendoTroca
  const caixaLivre = modo === 'nfce' ? caminhoDaTela('N01') : caminhoDaTela('D02')

  const itensAtivos = useMemo(() => (detalhe?.itens ?? []).filter((i) => !i.cancelado), [detalhe])
  const ultimo = itensAtivos[itensAtivos.length - 1] ?? null

  // Uma coisa por vez, na ordem em que chegou (o leitor pode bipar dois produtos seguidos).
  const enfileirar = useCallback((tarefa: () => Promise<void>) => {
    setOcupado((n) => n + 1)
    const p = fila.current.then(tarefa).finally(() => setOcupado((n) => n - 1))
    fila.current = p.catch(() => {})
    return p
  }, [])

  const mostrarErro = useCallback((titulo: string, tom: 'erro' | 'aviso' | 'positivo' = 'erro', textoApoio?: string) => {
    setAviso({ titulo, tom, texto: textoApoio })
  }, [])

  /** D05: relê o produto (frente e fundo de agora) e abre o aviso. `retorno`: de onde o Esc continua. */
  const avisarSemEstoque = useCallback(
    async (produto: ProdutoBuscado, erro: ErroRpc, retorno: 'barra' | 'busca') => {
      const fresco = lojaId
        ? await banco
            .buscar(lojaId, produto.codigo_formatado, 5)
            .then((lista) => lista.find((p) => p.id === produto.id) ?? null)
            .catch(() => null)
        : null
      setAviso(null)
      setSemEstoque({ produto: fresco ?? produto, mensagem: erro.message, retorno })
    },
    [lojaId],
  )

  const lancarProduto = useCallback(
    async (produto: Pick<ProdutoBuscado, 'id' | 'foto_path' | 'marca'>, quantidade: number) => {
      setAlertaEstoque(null) // a leitura nova apaga a faixa da anterior; só volta se este também ficar no mínimo
      const vendaId = await garantirVenda()
      setProdutos((m) => ({ ...m, [produto.id]: { foto_path: produto.foto_path, marca: produto.marca } }))
      const r = await banco.lancar(vendaId, produto.id, quantidade)
      setAlertaEstoque(r.alerta_estoque ?? null)
      await recarregar(vendaId)
    },
    [garantirVenda, recarregar],
  )

  // Foto do último item quando ele veio de fora desta tela (outra janela, recarga): pela busca do cadastro.
  useEffect(() => {
    if (!ultimo || !lojaId || produtos[ultimo.produto_id] !== undefined) return
    let vivo = true
    const guardar = (p: Pick<ProdutoBusca, 'foto_path' | 'marca'> | null) => vivo && setProdutos((m) => ({ ...m, [ultimo.produto_id]: p }))
    void banco
      .buscar(lojaId, String(ultimo.codigo), 5)
      .then((lista) => guardar(lista.find((x) => x.id === ultimo.produto_id) ?? null))
      .catch(() => guardar(null))
    return () => {
      vivo = false
    }
  }, [ultimo, lojaId, produtos])

  const pedirCancelamento = useCallback(
    async (n: number) => {
      const item = itensAtivos[n - 1]
      if (!item) {
        mostrarErro(`Não há item ${numeroItem(n)} no cupom`, 'aviso')
        return false
      }
      const alvo: ItemParaCancelar = {
        id: item.id,
        numero: n,
        descricao: item.descricao,
        quantidade: item.quantidade,
        unitario: Number(item.preco_unitario),
      }
      if (CancelarD06) {
        setCancelando(alvo)
        return true
      }
      const sim = await confirmar({
        titulo: 'Cancelar o item',
        pergunta: 'Cancelar o item?',
        perigo: true,
        detalhe: (
          <span className="font-mono">
            {numeroItem(n)} {alvo.descricao}
            <br />
            {alvo.quantidade} × {reais(alvo.unitario)} = {reais(alvo.quantidade * alvo.unitario)}
          </span>
        ),
      })
      if (!sim) return false
      try {
        await banco.cancelarItemDaVenda(alvo.id)
        await recarregar()
        return true
      } catch (e) {
        if (e instanceof ErroRpc && e.codigo === 'senha_supervisor') {
          mostrarErro('Cancelar item pede a senha do supervisor', 'aviso', 'A janela de senha chega com a D06.')
        } else mostrarErro(mensagemDe(e))
        return false
      }
    },
    [itensAtivos, confirmar, recarregar, mostrarErro],
  )

  /** Trata o que foi digitado (Enter) ou lido (leitor). Devolve true se o campo deve ficar vazio. */
  const processar = useCallback(
    (bruto: string) =>
      enfileirar(async () => {
        const e = interpretarEntrada(bruto)
        if (e.tipo === 'vazia' || e.tipo === 'so_quantidade') return
        setAlertaEstoque(null)
        if (e.tipo === 'erro') {
          setTexto(bruto)
          mostrarErro(e.mensagem, 'aviso')
          return
        }
        if (e.tipo === 'cancelar') {
          setTexto('')
          const feito = await pedirCancelamento(e.item)
          if (!feito) setTexto(bruto)
          return
        }
        if (e.tipo === 'nome') {
          setTexto('')
          setBusca({ termo: bruto })
          return
        }
        // código de barras ou cadastro
        if (!lojaId) return
        let lido: ProdutoBuscado | null = null
        try {
          const lista = await banco.buscar(lojaId, e.codigo)
          const produto = produtoExato(lista)
          if (!produto) {
            if (lista.length > 0) {
              setTexto('')
              setBusca({ termo: bruto })
            } else {
              setTexto(bruto)
              mostrarErro('Produto não encontrado', 'aviso', `Nenhum produto ativo com o código ${e.codigo}`)
            }
            return
          }
          setTexto('')
          lido = produto
          await lancarProduto(produto, e.quantidade)
          setAviso(null)
        } catch (err) {
          setTexto(bruto)
          if (lido && err instanceof ErroRpc && err.codigo === 'sem_estoque_frente') await avisarSemEstoque(lido, err, 'barra')
          else mostrarErro(mensagemDe(err), 'erro')
          void recarregar().catch(() => {})
        }
      }),
    [enfileirar, lojaId, lancarProduto, avisarSemEstoque, mostrarErro, pedirCancelamento, recarregar],
  )

  // Vindo do Caixa livre (moldura): location.state.lancar (Enter ou leitor) ou .abrirBusca (nome digitado).
  const pendente = useRef<{ lancar?: string; abrirBusca?: string } | null>((local.state as { lancar?: string; abrirBusca?: string } | null) ?? null)
  useEffect(() => {
    const p = pendente.current
    if (!p) return
    pendente.current = null
    navegar(local.pathname, { replace: true, state: null })
    if (p.abrirBusca) setBusca({ termo: p.abrirBusca })
    else if (p.lancar) void processar(p.lancar)
    // só na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sem nenhuma venda com itens (cancelou, finalizou noutra janela): volta para o Caixa livre.
  useEffect(() => {
    if (!vendas || ocupado > 0 || pendente.current || janelaAberta) return
    // venda vazia com cliente (F1 antes do 1º produto, no Caixa livre) continua aqui
    const vazia = (v: (typeof vendas)[number]) => v.qtd_itens === 0 && Number(v.credito_troca) === 0 && !v.cliente_id
    if (vendas.every(vazia) && vendas.length <= 1) {
      const final = avisoFinal.current
      avisoFinal.current = null
      // Cupom fiscal (N01): esta tela já é a venda do /caixa/nfce. Sem venda com itens ela fica vazia, pronta para o próximo cupom,
      // e o aviso da venda que fechou continua aqui em cima (não há outra tela para levá-lo).
      if (caixaLivre === local.pathname.replace(/(.)\/+$/, '$1')) return
      navegar(caixaLivre, { replace: true, state: final })
    }
  }, [vendas, ocupado, navegar, caixaLivre, janelaAberta, local.pathname])

  useLeitorCodigo(({ codigo, restoNoCampo }) => void processar(`${restoNoCampo}${codigo}`), {
    ativo: !janelaAberta,
    ignorar: () => !!document.querySelector('[aria-modal="true"]'),
  })

  const fecharAviso = () => {
    setAviso(null)
    focarComTextoSelecionado(campo.current)
  }

  /** Esc na D05: pela busca (D03) o cadastro volta selecionado; pelo leitor, o texto da barra fica selecionado. */
  const voltarDoSemEstoque = () => {
    const s = semEstoque
    // fecha a D05 primeiro (ela devolve o foco para a barra) e só então abre a busca, que pega o foco de volta
    flushSync(() => setSemEstoque(null))
    if (s?.retorno === 'busca') setBusca({ termo: s.produto.codigo_formatado, selecionar: true })
    else focarComTextoSelecionado(campo.current)
  }

  // A faixa é da venda em que o produto foi lido: trocar de venda (F7, F8, barra) a apaga.
  const vendaDaLeitura = useRef<string | null>(null)
  useEffect(() => {
    const id = atual?.id ?? null
    if (vendaDaLeitura.current && id && id !== vendaDaLeitura.current) setAlertaEstoque(null)
    if (id) vendaDaLeitura.current = id
  }, [atual?.id])

  /** Aviso da venda finalizada (número, troco e o que deu errado depois: gaveta, impressora): fica na tela e acompanha o Caixa livre. */
  const mostrarFinal = (titulo: string, problemas: string[], tomFixo?: 'positivo' | 'aviso') => {
    const tom = tomFixo ?? (problemas.length > 0 ? 'aviso' : 'positivo')
    const texto = problemas.length > 0 ? problemas.join(' · ') : undefined
    avisoFinal.current = { aviso: titulo, tom, texto }
    mostrarErro(titulo, tom, texto)
  }

  // N01 · a próxima NFC-e (série do terminal e número) que o cupom mostra; relê quando uma venda fecha. O número de verdade sai no finalizar_venda.
  useEffect(() => {
    if (!nfce || !terminal) return
    let vivo = true
    void nfce
      .proximaDoTerminal(terminal.id)
      .then((p) => vivo && setProximaNfce(p))
      .catch(() => vivo && setProximaNfce(null))
    return () => {
      vivo = false
    }
  }, [nfce, terminal, versaoNfce])

  /** N02 fechou: o aviso diz em que pé a NFC-e ficou (autorizada, contingência, aguardando ou venda abandonada). */
  const fecharEmissao = (como: ComoFechouEmissao) => {
    const e = emitindo
    const nota = emitida.current
    emitida.current = null
    setEmitindo(null)
    setVersaoNfce((v) => v + 1)
    if (!e) return
    const doc = `NFC-e ${e.serie}/${e.numero}`
    const troco = e.troco > 0 ? ` · troco ${reais(e.troco)}` : ''
    if (como === 'emitida') {
      if (nota?.situacao === 'contingencia') mostrarFinal(`${doc} emitida em contingência${troco}`, [...e.problemas, 'A SEFAZ ainda não autorizou esta nota'], 'aviso')
      else mostrarFinal(`${doc} autorizada${troco}`, e.problemas)
    } else if (como === 'cancelada') {
      mostrarFinal(`${doc} · venda cancelada`, e.problemas, 'aviso')
    } else {
      mostrarFinal(`${doc} finalizada${troco} · aguardando autorização`, [...e.problemas, 'Retome pelo aviso de vendas aguardando a SEFAZ, abaixo da busca'], 'aviso')
    }
  }

  /** CPF/CNPJ na nota (N01): a venda abre se ainda não existe (como o F1). O banco confere os dígitos. */
  const definirCpf = async (documento: string | null) => {
    const vendaId = await garantirVenda()
    await nfce?.definirCpf(vendaId, documento)
    await recarregar(vendaId).catch(() => {})
  }

  /** Esc ou impresso na pré-visualização (D10): volta à venda seguinte ou ao Caixa livre, pelo efeito que olha as vendas abertas. */
  const fecharPrevia = (res: ResultadoDaPrevia) => {
    const p = previa
    setPrevia(null)
    if (!p) return
    const problemas = [...p.problemas, ...(res.aviso ? [res.aviso] : []), ...(res.falha ? [res.falha] : [])]
    mostrarFinal(res.falha ? `${p.msg} · cupom não impresso` : p.msg, problemas)
  }

  const novaVenda = () => {
    if (!vendas) return
    if (!atual || atual.qtd_itens === 0) {
      mostrarErro('A venda atual ainda está vazia', 'aviso', 'Lance um produto antes de abrir outra venda.')
      return
    }
    if (vendas.length >= MAXIMO_VENDAS) {
      mostrarErro(`Máximo de ${MAXIMO_VENDAS} vendas abertas por caixa`, 'aviso')
      return
    }
    void enfileirar(async () => {
      try {
        const id = await banco.abrir(terminal!.id, modo)
        setAviso(null)
        await recarregar(id)
      } catch (e) {
        mostrarErro(mensagemDe(e), 'aviso')
      }
    })
  }

  const trocarVenda = () => {
    if (!vendas || vendas.length < 2) return
    const i = vendas.findIndex((v) => v.id === atual?.id)
    selecionar(vendas[(i + 1) % vendas.length].id)
    setAviso(null)
  }

  // Troca sem produto novo: a venda tem Crédito de troca e nenhum item. O F6 oferece desfazer a troca (D18), não cancelar o cupom.
  const semItensComTroca = !!atual && atual.qtd_itens === 0 && Number(atual.credito_troca) > 0
  const cancelarCupom = async () => {
    if (!atual) return
    if (semItensComTroca) {
      setAviso(null)
      setDesfazerTrocaVendaId(atual.id)
      return
    }
    if (atual.qtd_itens === 0) return
    const sim = await confirmar({
      titulo: 'Cancelar cupom',
      pergunta: 'Todos os itens foram cancelados. Deseja cancelar o cupom?',
    })
    if (!sim) return
    void enfileirar(async () => {
      try {
        await banco.cancelarCupom(atual.id)
        // volta para outra venda que ainda tem itens (ou o Caixa livre, pelo efeito acima)
        await recarregar(null)
      } catch (e) {
        mostrarErro(mensagemDe(e))
      }
    })
  }

  // A venda atual mudou (tempo real, outro terminal, F8) ou sumiu enquanto o pagamento estava aberto: fecha, sem pagar a outra.
  useEffect(() => {
    if (pagamentoVendaId && atual?.id !== pagamentoVendaId) setPagamentoVendaId(null)
    if (desfazerTrocaVendaId && atual?.id !== desfazerTrocaVendaId) setDesfazerTrocaVendaId(null)
  }, [atual?.id, pagamentoVendaId, desfazerTrocaVendaId])

  const semAcaoAinda = () => {}
  const abrirMenu = () => setMenuAberto(true)
  // F3: só com item na venda (caixa fechado o portão já tirou da venda; o banco recusa de novo)
  const abrirPagamento = () => {
    if (!atual || atual.qtd_itens === 0 || !detalhe) return
    setAviso(null)
    setPagamentoVendaId(detalhe.id)
  }
  const abrirCliente = () => setClienteAberto(true)
  // F10: precisa de item no cupom. F9: precisa da venda (a primeira leitura abre a venda).
  const abrirAlterarValor = () => {
    if (!atual || !detalhe || itensAtivos.length === 0) {
      mostrarErro('Não há item para alterar o valor', 'aviso', 'Lance um produto antes de apertar F10.')
      return
    }
    setAviso(null)
    setAlterandoValor(true)
  }
  const abrirObservacao = () => {
    if (!atual || !detalhe) {
      mostrarErro('Não há venda aberta para a observação', 'aviso', 'Lance um produto antes de apertar F9.')
      return
    }
    setAviso(null)
    setObservando(true)
  }

  const definirCliente = async (clienteId: string | null) => {
    const vendaId = await garantirVenda()
    await definirClienteVenda({ p_venda_id: vendaId, p_cliente_id: clienteId as string })
    await recarregar(vendaId).catch(() => {})
  }

  const vazia = !atual || atual.qtd_itens === 0
  const desativadasNoMenu: AcaoMenu[] = [
    ...desativadasPeloCaixa,
    ...(vazia ? (['nova_venda', 'alterar_valor'] as AcaoMenu[]) : []),
    ...(vazia && !semItensComTroca ? (['cancelar_cupom'] as AcaoMenu[]) : []),
    ...(!vendas || vendas.length < 2 ? (['trocar_venda'] as AcaoMenu[]) : []),
  ]

  const escolherNoMenu = (acao: AcaoMenu) => {
    setMenuAberto(false)
    if (acao === 'identificar_cliente') abrirCliente()
    else if (acao === 'nova_venda') novaVenda()
    else if (acao === 'trocar_venda') trocarVenda()
    else if (acao === 'cancelar_cupom') void cancelarCupom()
    else if (acao === 'alterar_valor') abrirAlterarValor()
    else if (acao === 'observacao') abrirObservacao()
    else if (ehMovimento(acao)) setMovimento(acao)
    else mostrarErro(avisoSemTela(acao), 'aviso')
  }

  // Com a pré-visualização do cupom (D10) na tela, as teclas são só dela (Enter imprime, Esc volta): nenhuma tecla da venda age
  useTeclasDaTela(
    previa
      ? []
      : [
          { tecla: 'F1', rotulo: 'Cliente', acao: abrirCliente }, // D13 (F2 dentro dele: D14)
          { tecla: 'F3', rotulo: 'Pagamento', acao: abrirPagamento }, // D07
          { tecla: 'F6', rotulo: 'Cancelar cupom', acao: () => void cancelarCupom() },
          { tecla: 'F7', rotulo: 'Nova venda', acao: novaVenda },
          { tecla: 'F8', rotulo: 'Trocar venda', acao: trocarVenda },
          { tecla: 'F9', acao: abrirObservacao }, // D12
          { tecla: 'F10', rotulo: 'Alterar valor', acao: abrirAlterarValor }, // D12
          { tecla: 'F11', rotulo: 'Menu', acao: abrirMenu }, // D11
          ...(aviso ? [{ tecla: 'Esc', acao: fecharAviso }] : []),
        ],
  )

  // Ao fechar uma janela, o foco volta para a busca.
  const antes = useRef(janelaAberta)
  useEffect(() => {
    if (antes.current && !janelaAberta) campo.current?.focus()
    antes.current = janelaAberta
  }, [janelaAberta])

  const ultimoItem: DadosUltimoItem | null = ultimo
    ? {
        descricao: ultimo.descricao,
        cadastro: String(ultimo.codigo).padStart(6, '0'),
        quantidade: ultimo.quantidade,
        unitario: Number(ultimo.preco_unitario),
        foto_path: produtos[ultimo.produto_id]?.foto_path ?? null,
        marca: produtos[ultimo.produto_id]?.marca ?? null,
      }
    : null
  const total = Number(detalhe?.total ?? atual?.total ?? 0)
  const qtdItens = detalhe?.qtd_itens ?? atual?.qtd_itens ?? 0

  // Cupom fiscal: o documento que vai na nota é o digitado na venda (CPF na nota) ou, sem ele, o do cliente do F1
  const documentoNota = nfce ? nfce.documentoDaNota(detalhe?.cpf_na_nota, detalhe?.cliente?.documento) : null
  const clienteDoCupom = detalhe?.cliente
    ? { nome: detalhe.cliente.nome, documento: (nfce ? documentoNota?.texto : detalhe.cliente.documento) ?? undefined }
    : documentoNota
      ? { nome: 'Consumidor identificado', documento: documentoNota.texto }
      : undefined

  // D10: o DAV fechou. A pré-visualização do cupom ocupa o lugar da venda até Enter (imprime) ou Esc (volta).
  if (previa) return <PreviaCupom vendaId={previa.vendaId} avisos={previa.problemas} aoFechar={fecharPrevia} />

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3 px-4 pt-3 pb-[100px] tablet:grid tablet:grid-cols-[460px_minmax(0,1fr)] tablet:grid-rows-[auto_minmax(0,1fr)] tablet:gap-x-6 tablet:gap-y-4 tablet:px-5 tablet:pt-4 tablet:pb-5 computador:grid-cols-[560px_minmax(0,1fr)] computador:px-6 computador:pb-6"
    >
      <h1 className="sr-only">Venda em andamento</h1>

      <div className="order-1 flex flex-col gap-3 tablet:col-start-2 tablet:row-start-1">
        <BarraBusca
          ref={campo}
          autoFocus
          value={texto}
          aoMenu={abrirMenu}
          onChange={(e) => {
            const v = e.target.value
            setTexto(v)
            if (aviso) setAviso(null)
            // o 1º caractere abre a busca (D03), que pega o foco com o texto; ela trata 2*, código exato e -n
            if (v.trim()) {
              setBusca({ termo: v })
              setTexto('')
            }
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            void processar(texto)
          }}
        />
        {aviso && (
          <Aviso
            tom={aviso.tom}
            titulo={aviso.titulo}
            acao={
              <button type="button" onClick={fecharAviso} className="inline-flex items-center gap-1.5 text-celula text-secundario">
                <Tecla>Esc</Tecla>
                <span className="sr-only tablet:not-sr-only">Voltar</span>
              </button>
            }
          >
            {aviso.texto}
          </Aviso>
        )}
      </div>

      <div className="order-2 flex min-w-0 items-center justify-between gap-4 tablet:col-start-1 tablet:row-start-1 tablet:self-start">
        <BarraVendas vendas={vendas ?? []} atualId={atual?.id ?? null} aoEscolher={(id) => (selecionar(id), setAviso(null))} className="flex-1" />
        <span className="hidden shrink-0 font-mono text-meta text-secundario computador:inline">F7 nova · F8 trocar</span>
      </div>

      <div className="order-3 flex min-h-0 flex-col gap-4 tablet:col-start-2 tablet:row-start-2">
        {nfce && terminal && (
          <nfce.FaixaNfce
            className="shrink-0"
            terminalId={terminal.id}
            versao={versaoNfce}
            documento={documentoNota?.texto ?? null}
            aoDefinirCpf={definirCpf}
            aoRetomar={(n) => {
              emitida.current = null
              setAviso(null)
              setEmitindo({ ...n, troco: 0, problemas: [] })
            }}
          />
        )}
        <UltimoItem item={ultimoItem} className="shrink-0" />
        {/* no celular o total fica na barra de baixo: sem faixa, este bloco não ocupa lugar */}
        <div className={cx('mt-auto flex-col gap-4', alertaEstoque ? 'flex' : 'hidden tablet:flex')}>
          <FaixaEstoqueBaixo alerta={alertaEstoque} />
          <BlocoTotal total={total} itens={qtdItens} className="hidden tablet:flex" />
        </div>
        <div className="hidden shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-3 tablet:grid computador:grid-cols-[minmax(0,1fr)_196px]">
          <Botao variante="principal" tamanho="venda" tecla="F3" sub={modo === 'nfce' ? 'Finalizar e emitir a NFC-e' : 'Finalizar a venda'} onClick={abrirPagamento} disabled={!atual || atual.qtd_itens === 0}>
            Formas de pagamento
          </Botao>
          <Botao tamanho="venda" tecla="F6" onClick={() => void cancelarCupom()} disabled={!atual || (atual.qtd_itens === 0 && !semItensComTroca)}>
            {semItensComTroca ? 'Desfazer troca' : 'Cancelar cupom'}
          </Botao>
        </div>
      </div>

      <CupomTela
        className="order-4 min-h-[240px] flex-1 tablet:col-start-1 tablet:row-start-2 tablet:min-h-0"
        itens={itensAtivos.map((i) => ({
          cadastro: String(i.codigo).padStart(6, '0'),
          descricao: i.descricao,
          quantidade: i.quantidade,
          unitario: Number(i.preco_unitario),
        }))}
        cliente={clienteDoCupom}
        titulo={nfce ? nfce.tituloDoCupom(proximaNfce) : undefined}
        rotuloDocumento={modo === 'nfce' ? (documentoNota?.rotulo ?? 'CPF na nota') : undefined}
      />

      <BarraCelular legenda={textoItens(qtdItens)} valor={reais(total)}>
        <Botao variante="principal" tecla="F3" onClick={abrirPagamento} disabled={!atual || atual.qtd_itens === 0}>
          Pagamento
        </Botao>
      </BarraCelular>

      {
        <BuscaProduto
          aberta={busca !== null}
          buscar={lojaId ? (t) => banco.buscar(lojaId, t, 50) : undefined}
          termoInicial={busca?.termo ?? ''}
          selecionarTexto={busca?.selecionar}
          aoMenu={abrirMenu}
          aoCancelarItem={(n) => {
            setBusca(null)
            void enfileirar(async () => void (await pedirCancelamento(n)))
          }}
          aoEscolher={(produto, quantidade) => {
            setBusca(null)
            void enfileirar(async () => {
              try {
                await lancarProduto(produto, quantidade)
                setAviso(null)
              } catch (err) {
                if (err instanceof ErroRpc && err.codigo === 'sem_estoque_frente') await avisarSemEstoque(produto, err, 'busca')
                else mostrarErro(mensagemDe(err), 'erro')
              }
            })
          }}
          aoFechar={() => setBusca(null)}
        />
      }

      {alterandoValor && (
        <AlterarValor
          itens={itensAtivos.map(
            (i): ItemDoCupom => ({
              id: i.id,
              produtoId: i.produto_id,
              codigo: i.codigo,
              descricao: i.descricao,
              quantidade: i.quantidade,
              precoTabela: Number(i.preco_tabela),
              precoUnitario: Number(i.preco_unitario),
              foto_path: produtos[i.produto_id]?.foto_path,
              marca: produtos[i.produto_id]?.marca,
            }),
          )}
          totalVenda={total}
          aoConcluir={(alterou) => {
            setAlterandoValor(false)
            if (alterou) void recarregar().catch(() => {})
          }}
        />
      )}

      {observando && detalhe && (
        <Observacao
          vendaId={detalhe.id}
          atual={detalhe.observacao}
          aoFechar={() => setObservando(false)}
          aoGravar={(texto) => {
            setObservando(false)
            mostrarErro(texto ? 'Observação gravada no cupom' : 'Observação apagada do cupom', 'positivo')
            void recarregar().catch(() => {})
          }}
        />
      )}

      {semEstoque && <ProdutoSemEstoque produto={semEstoque.produto} mensagem={semEstoque.mensagem} aoVoltar={voltarDoSemEstoque} />}

      {cancelando && CancelarD06 && (
        <CancelarD06
          item={cancelando}
          aoConcluir={(cancelou) => {
            const numero = cancelando.numero
            setCancelando(null)
            if (cancelou) void recarregar().catch(() => {})
            else setTexto(`-${numero}`) // voltou sem cancelar: o "-2" continua na busca, como com o Sim/Não da moldura
          }}
        />
      )}

      {detalhe && pagamentoVendaId === detalhe.id && (
        <FormasPagamento
          key={detalhe.id}
          aberta
          venda={{
            id: detalhe.id,
            total: Number(detalhe.total),
            creditoTroca: Number(detalhe.credito_troca ?? 0),
            subtotal: Number(detalhe.subtotal ?? detalhe.total),
            descontoItens: Number(detalhe.desconto_itens ?? 0),
            cliente: detalhe.cliente ? { id: detalhe.cliente.id, nome: detalhe.cliente.nome } : null,
          }}
          aoFechar={() => setPagamentoVendaId(null)}
          aoIdentificarCliente={() => setClienteAberto(true)}
          aoFinalizando={setFinalizandoPagamento}
          aoFinalizar={(r) => {
            setPagamentoVendaId(null)
            setAlertaEstoque(null)
            const doc = r.tipo === 'nfce' ? `NFC-e ${r.serie}/${r.numero}` : `DAV ${r.numero}`
            const troco = Number(r.troco) > 0 ? ` · troco ${reais(Number(r.troco))}` : ''
            const msg = r.tipo === 'nfce' ? `${doc} finalizada${troco} · aguardando autorização` : `${doc} finalizado${troco}`
            // o que deu errado depois de a venda fechar (gaveta, impressora) vai junto do aviso, em tom de aviso
            const problemas = r.avisoGaveta ? [r.avisoGaveta] : []
            // NFC-e (N01): a N02 emite e o aviso final sai quando ela fecha (autorizada, contingência, aguardando). Sem a N01 (pasta ainda não
            // juntada) a venda só fica aguardando autorização, como antes.
            if (r.tipo === 'nfce' && nfce && r.nfce_id) {
              emitida.current = null
              setEmitindo({ nfceId: r.nfce_id, vendaId: r.venda_id, serie: r.serie, numero: r.numero, troco: Number(r.troco), problemas })
            } else mostrarFinal(msg, problemas)
            // O DAV abre a pré-visualização do cupom (D10): o operador decide se imprime. A NFC-e imprime o DANFE pelo fiscal (N03).
            if (r.tipo === 'dav') setPrevia({ vendaId: r.venda_id, msg, problemas })
            setVersaoNfce((v) => v + 1)
            void recarregar(null).catch(() => {})
          }}
        />
      )}

      {emitindo && nfce && (
        <nfce.JanelaEmitindoNfce
          key={emitindo.nfceId}
          aberta
          nfceId={emitindo.nfceId}
          vendaId={emitindo.vendaId}
          aoEmitida={(r) => (emitida.current = r)}
          aoFechar={fecharEmissao}
        />
      )}

      <MenuPrincipal aberta={menuAberto} aoFechar={() => setMenuAberto(false)} aoEscolher={escolherNoMenu} desativadas={desativadasNoMenu} />

      <JanelasDeMovimento
        acao={movimento}
        aoFechar={() => setMovimento(null)}
        vendaId={atual?.id ?? null}
        cliente={detalhe?.cliente ?? null}
        aoAvisar={(titulo) => mostrarErro(titulo, 'positivo')}
        aoMudarCupom={() => void recarregar().catch(() => {})}
      />
      {desfazerTrocaVendaId && atual?.id === desfazerTrocaVendaId && (
        <JanelaDesfazerTroca
          key={desfazerTrocaVendaId}
          aberta
          vendaId={desfazerTrocaVendaId}
          aoFechar={() => setDesfazerTrocaVendaId(null)}
          aoConcluir={() => {
            setDesfazerTrocaVendaId(null)
            mostrarErro('Troca desfeita', 'positivo')
            void recarregar(null).catch(() => {})
          }}
        />
      )}
      <JanelasDeCliente
        aberta={clienteAberto}
        aoFechar={() => setClienteAberto(false)}
        clienteAtual={detalhe?.cliente ? { id: detalhe.cliente.id, nome: detalhe.cliente.nome } : null}
        definir={definirCliente}
      />
    </div>
  )
}
