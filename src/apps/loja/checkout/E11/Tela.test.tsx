import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '@/apps/loja/_moldura/armazenamento'
import * as rpc from '@/lib/rpc'
import { rpcLojaExemplo } from '@/apps/loja/_moldura/exemplos-rpc'
import { lerValor, rotuloPagamento } from '../_comum/pagamento'
import { chavePedido, lerPedidoEnviado } from '../_comum/pedido'
import { gravarRascunho, lerRascunho, novoRascunho, type EntregaRascunho } from '../_comum/rascunho'
import rota from './rota'

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  // dados completos da moldura (lojas, categorias, catálogo); o teste só troca o que precisa
  return { ...real, ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo, lojaCatalogo: vi.fn(), lojaCriarPedido: vi.fn(), lojaPedidoPorUuid: vi.fn() }
})

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'papelito', nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: 'lion', nome: 'Lion Rolling Circus KS Alfafa', preco: 9, quantidade: 1 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
  { produtoId: 'piteira', nome: 'Piteira de vidro 6 mm', preco: 25, quantidade: 1 },
]
type Catalogo = Awaited<ReturnType<typeof rpc.lojaCatalogo>>
const linha = (id: string, preco: number, promo: boolean) => ({ id, marca: id, preco, promocao_3por2: promo, disponivel: 10 })
/** Catálogo de agora; `mudou` troca o preço de produtos (o carrinho guarda o preço de quando foi posto). */
const catalogoCom = (mudou: Record<string, number> = {}) =>
  [
    linha('zomo', mudou.zomo ?? 5, true),
    linha('papelito', mudou.papelito ?? 7, true),
    linha('lion', mudou.lion ?? 9, true),
    linha('macarico', mudou.macarico ?? 45, false),
    linha('piteira', mudou.piteira ?? 25, false),
  ] as unknown as Catalogo
const CATALOGO = catalogoCom()
const ENTREGA: EntregaRascunho = { tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214', complemento: '', referencia: '', taxa: 7 }
const UUID = '7b1e3c4a-0000-4000-8000-000000000001'

function preparar({ entrega = ENTREGA as EntregaRascunho | null, colaborador = true } = {}) {
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
  localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  localStorage.setItem(CHAVES.carrinho('pnz'), JSON.stringify(CARRINHO))
  gravarRascunho({
    ...novoRascunho('pnz'),
    uuidLocal: UUID,
    cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' },
    colaborador: colaborador ? { id: '00000000-0000-4000-8000-00000000c001', nome: 'Carla' } : null,
    entrega: entrega ?? undefined,
    etapas: { dados: true, entrega: !!entrega, pagamento: false },
  })
}

async function abrir() {
  const r = renderApp('/loja/pnz/checkout/pagamento')
  await screen.findByRole('heading', { level: 2, name: '3. Pagamento' }, { timeout: 4000 })
  // espera o catálogo (etiqueta 3 por 2) antes de olhar valores
  await waitFor(() => expect(screen.getByRole('complementary')).toHaveAttribute('aria-busy', 'false'))
  return r
}
const resumo = () => screen.getByRole('complementary')
const escolher = (nome: RegExp) => fireEvent.click(screen.getByRole('radio', { name: nome }))
const confirmarMaior = () => fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ }))
const confirmar = () => fireEvent.click(screen.getByRole('button', { name: /Confirmar pedido/ }))

/** Linhas do pedido como o servidor grava (interno.itens_pedido); o isqueiro pode ter outro preço. */
const itensDoServidor = (macarico = 45) => [
  { produto_id: 'zomo', codigo: 1, descricao: 'Seda Zomo King Size Brown', unidade: 'UN', quantidade: 2, preco_unitario: 5, total: 10 },
  { produto_id: 'papelito', codigo: 2, descricao: 'Seda Papelito King Size Brown Large', unidade: 'UN', quantidade: 1, preco_unitario: 7, total: 7 },
  { produto_id: 'lion', codigo: 3, descricao: 'Lion Rolling Circus KS Alfafa', unidade: 'UN', quantidade: 1, preco_unitario: 9, total: 9 },
  { produto_id: 'macarico', codigo: 4, descricao: 'Isqueiro maçarico Smoking', unidade: 'UN', quantidade: 1, preco_unitario: macarico, total: macarico },
  { produto_id: 'piteira', codigo: 5, descricao: 'Piteira de vidro 6 mm', unidade: 'UN', quantidade: 1, preco_unitario: 25, total: 25 },
]
/** Mensagem no formato de interno.mensagem_pedido (0900_loja.sql). */
const mensagemDoServidor = (total: number, pagamento: string, entrega = '*Endereço:* Rua Dr. Pacífico da Luz, 214 · Areia Branca') =>
  ['*Pedido PNZ-1043* · Smoke House PNZ', '', '*Cliente:* Mariana Albuquerque', '', '*Itens*', '• 2x Seda Zomo King Size Brown — R$ 10,00', '', entrega, '', `*Total: R$ ${total.toFixed(2).replace('.', ',')}*`, `*Pagamento:* ${pagamento}`].join('\n')

type Criado = Awaited<ReturnType<typeof rpc.lojaCriarPedido>>
/** Pedido que o servidor devolve: crédito em 3x, R$ 98,00 com o isqueiro a R$ 45; a R$ 55 sobe para R$ 108,00. */
const criadoDe = (macarico = 45, sobre: Partial<Criado> = {}): Criado => ({
  pedido_id: 'p1',
  codigo: 'PNZ-1043',
  total: 53 + macarico,
  mensagem_whatsapp: mensagemDoServidor(53 + macarico, 'Cartão de crédito em 3x sem juros'),
  whatsapp_loja: '5587988257595',
  criado_em: '2026-12-01T18:20:00+00:00',
  subtotal: 51 + macarico,
  desconto_promocao: 5,
  desconto_pix: 0,
  taxa_entrega: 7,
  itens: itensDoServidor(macarico),
  ...sobre,
})
const CRIADO = criadoDe()

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(rpc.lojaCatalogo).mockReset().mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? CATALOGO : rpcLojaExemplo.lojaCatalogo(a)))
  vi.mocked(rpc.lojaCriarPedido).mockReset().mockResolvedValue(CRIADO)
  vi.mocked(rpc.lojaPedidoPorUuid).mockReset().mockResolvedValue(null)
})

describe('E11 · regras do pagamento', () => {
  test('E11 · valor do troco: "100", "100,50", "R$ 1.200,00"; vazio é sem troco', () => {
    expect(lerValor('100')).toBe(100)
    expect(lerValor('100,50')).toBe(100.5)
    expect(lerValor('R$ 1.200,00')).toBe(1200)
    expect(lerValor('')).toBeNull()
    expect(lerValor('cem')).toBeNaN()
  })

  test('E11 · rótulo: crédito em 3x de R$ 32,67 sem juros; dinheiro com troco', () => {
    expect(rotuloPagamento({ forma: 'credito', parcelas: 3 }, 98)).toBe('Cartão de crédito em 3x de R$ 32,67 sem juros')
    expect(rotuloPagamento({ forma: 'dinheiro', parcelas: 1, troco_para: 100 }, 98)).toBe('Dinheiro · troco para R$ 100,00')
    expect(rotuloPagamento({ forma: 'pix', parcelas: 1 }, 93.45)).toBe('Pix')
  })
})

describe('E11 · Checkout · pagamento', () => {
  test('E11 · rota /loja/<sigla>/checkout/pagamento, pública', () => {
    expect(rota.caminho).toBe(':sigla/checkout/pagamento')
    expect(rota.permissao).toBeUndefined()
  })

  test('E11 · sem a entrega preenchida volta para a E10', async () => {
    preparar({ entrega: null })
    const { rotaAtual } = renderApp('/loja/pnz/checkout/pagamento')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout/entrega'), { timeout: 4000 })
  })

  test('E11 · etapas 1 e 2 resumidas com Alterar', async () => {
    preparar()
    await abrir()
    expect(screen.getByRole('region', { name: '1. Seus dados' })).toHaveTextContent('Mariana Albuquerque · (87) 98841-2207')
    const entrega = screen.getByRole('region', { name: '2. Entrega ou retirada' })
    expect(entrega).toHaveTextContent('Entrega em Rua Dr. Pacífico da Luz, 214 · Areia Branca · 20 a 60 min')
    expect(within(entrega).getByRole('link', { name: 'Alterar entrega ou retirada' })).toHaveAttribute('href', '/loja/pnz/checkout/entrega')
  })

  test('E11 · cinco formas e nada de boleto (P7)', async () => {
    preparar()
    await abrir()
    const formas = within(screen.getByRole('group', { name: 'Forma de pagamento' })).getAllByRole('radio')
    expect(formas.map((f) => (f as HTMLInputElement).value)).toEqual(['pix', 'credito', 'debito', 'carteira', 'dinheiro'])
    expect(screen.queryByText(/boleto/i)).not.toBeInTheDocument()
  })

  test('E11 · Pix é o padrão: R$ 93,45 com desconto; no crédito o total vira R$ 98,00 em até 3x', async () => {
    preparar()
    await abrir()
    expect(screen.getByRole('radio', { name: /^Pix/ })).toBeChecked()
    expect(within(resumo()).getByText('R$ 93,45')).toBeInTheDocument()
    escolher(/Cartão de crédito/)
    expect(within(resumo()).getByText('R$ 98,00')).toBeInTheDocument()
    expect(within(resumo()).queryByText(/Desconto Pix/)).not.toBeInTheDocument()
    const parcelas = within(screen.getByRole('group', { name: 'Parcelamento' })).getAllByRole('radio')
    expect(parcelas).toHaveLength(3)
    fireEvent.click(screen.getByRole('radio', { name: /3x de R\$\s32,67 sem juros/ }))
    expect(within(resumo()).getByText(/em 3x de R\$\s32,67 sem juros no cartão/)).toBeInTheDocument()
  })

  test('E11 · sem confirmar 18+ não envia', async () => {
    preparar()
    await abrir()
    confirmar()
    expect(await screen.findByText('Confirme que você tem 18 anos ou mais.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Confirmo que tenho 18 anos/ })).toHaveFocus()
    expect(rpc.lojaCriarPedido).not.toHaveBeenCalled()
  })

  test('E11 · dinheiro: troco menor que o total ou fora do formato é recusado', async () => {
    preparar()
    await abrir()
    escolher(/Dinheiro/)
    confirmarMaior()
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '50' } })
    confirmar()
    expect(await screen.findByText(/O valor para o troco é menor que o total \(R\$\s98,00\)\./)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: 'cem' } })
    confirmar()
    expect(await screen.findByText('Digite só o valor, ex.: 100.')).toBeInTheDocument()
    expect(rpc.lojaCriarPedido).not.toHaveBeenCalled()
  })

  test('E11 · confirmar cria o pedido com uuid_local, colaborador_id e entrega sem a taxa; abre a E12', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    escolher(/Cartão de crédito/)
    fireEvent.click(screen.getByRole('radio', { name: /3x de/ }))
    fireEvent.change(screen.getByLabelText('Observações'), { target: { value: ' Tocar a campainha ' } })
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaCriarPedido).toHaveBeenCalledWith({
      p_loja: 'PNZ',
      p_pedido: {
        itens: CARRINHO.map((i) => ({ produto_id: i.produtoId, quantidade: i.quantidade })),
        cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '1994-11-27' },
        entrega: { tipo: 'entrega', bairro: 'Areia Branca', rua: 'Rua Dr. Pacífico da Luz', numero: '214' },
        pagamento: { forma: 'credito', parcelas: 3 },
        observacao: 'Tocar a campainha',
        colaborador_id: '00000000-0000-4000-8000-00000000c001',
        uuid_local: UUID,
      },
    })
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toEqual([])
    expect(lerRascunho('pnz')).toBeNull()
    expect(lerPedidoEnviado('PNZ-1043')).toMatchObject({ codigo: 'PNZ-1043', total: 98, whatsappLoja: '5587988257595', criadoEm: '2026-12-01T18:20:00+00:00', pagamento: { forma: 'credito', parcelas: 3 } })
    // nada de hora do aparelho no que a E12 recebe
    expect(JSON.parse(sessionStorage.getItem(chavePedido('PNZ-1043'))!)).not.toHaveProperty('enviadoEm')
  })

  test('E11 · dinheiro com troco manda troco_para; sem colaborador não manda colaborador_id', async () => {
    preparar({ colaborador: false })
    const { rotaAtual } = await abrir()
    escolher(/Dinheiro/)
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '100' } })
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    const pedido = vi.mocked(rpc.lojaCriarPedido).mock.calls[0][0].p_pedido as Record<string, unknown>
    expect(pedido.pagamento).toEqual({ forma: 'dinheiro', parcelas: 1, troco_para: 100 })
    expect(pedido).not.toHaveProperty('colaborador_id')
  })

  test('E11 · sem estoque: mostra o aviso do servidor e "Editar carrinho"; tentar de novo usa o mesmo uuid', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('sem_estoque', 'Só temos 1 de Isqueiro maçarico Smoking nesta loja.'))
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Só temos 1 de Isqueiro maçarico Smoking nesta loja.')
    expect(within(alerta).getByRole('button', { name: 'Editar carrinho' })).toBeInTheDocument()
    expect(rotaAtual()).toBe('/loja/pnz/checkout/pagamento')
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toHaveLength(5)
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    const uuids = vi.mocked(rpc.lojaCriarPedido).mock.calls.map((c) => (c[0].p_pedido as { uuid_local: string }).uuid_local)
    expect(uuids).toEqual([UUID, UUID])
  })

  test('E11 · sem conexão: avisa que pode tentar de novo sem pedido em dobro', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    preparar()
    await abrir()
    confirmarMaior()
    confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent('o pedido não sai em dobro')
  })

  test('E11 · enquanto envia, o botão fica desligado (dois toques não mandam dois pedidos)', async () => {
    let terminar: (v: typeof CRIADO) => void = () => {}
    vi.mocked(rpc.lojaCriarPedido).mockImplementation(() => new Promise((ok) => (terminar = ok)))
    preparar()
    await abrir()
    confirmarMaior()
    confirmar()
    const botao = await screen.findByRole('button', { name: 'Enviando pedido…' })
    expect(botao).toBeDisabled()
    fireEvent.click(botao)
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
    terminar(CRIADO)
  })
})

describe('E11 · vale o preço do banco, não o guardado no carrinho', () => {
  beforeEach(() => {
    // o isqueiro subiu de R$ 45 para R$ 55 depois de posto no carrinho
    vi.mocked(rpc.lojaCatalogo).mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? catalogoCom({ macarico: 55 }) : rpcLojaExemplo.lojaCatalogo(a)))
  })

  test('E11 · total, linha do resumo e parcelas usam o preço de agora (R$ 108,00 no crédito, 3x de R$ 36,00)', async () => {
    preparar()
    await abrir()
    escolher(/Cartão de crédito/)
    expect(within(resumo()).getByText('R$ 108,00')).toBeInTheDocument()
    expect(within(resumo()).getByText(/1 × R\$\s55,00/)).toBeInTheDocument()
    expect(within(resumo()).queryByText(/1 × R\$\s45,00/)).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /3x de R\$\s36,00 sem juros/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar pedido · R\$\s108,00/ })).toBeInTheDocument()
  })

  test('E11 · Pix sobre o preço de agora: R$ 102,95', async () => {
    preparar()
    await abrir()
    expect(within(resumo()).getByText('R$ 102,95')).toBeInTheDocument()
  })

  test('E11 · troco para R$ 100 não passa quando o total de agora é R$ 108 (pelo preço guardado seria R$ 98)', async () => {
    preparar()
    await abrir()
    escolher(/Dinheiro/)
    confirmarMaior()
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '100' } })
    confirmar()
    expect(await screen.findByText(/O valor para o troco é menor que o total \(R\$\s108,00\)\./)).toBeInTheDocument()
    expect(rpc.lojaCriarPedido).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '110' } })
    confirmar()
    await waitFor(() => expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1))
  })

  test('E11 · a E12 recebe itens, totais e hora do que o servidor gravou (isqueiro R$ 55,00, total R$ 108,00)', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockResolvedValue(criadoDe(55))
    preparar()
    const { rotaAtual } = await abrir()
    escolher(/Cartão de crédito/)
    fireEvent.click(screen.getByRole('radio', { name: /3x de/ }))
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    const enviado = lerPedidoEnviado('PNZ-1043')!
    expect(enviado.total).toBe(108)
    expect(enviado.itens).toHaveLength(5)
    expect(enviado.itens[3]).toEqual({ produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', quantidade: 1, precoUnitario: 55, total: 55 })
    expect(enviado.totais).toEqual({ subtotal: 106, promocao: 5, descontoPix: 0, taxaEntrega: 7 })
    expect(enviado.criadoEm).toBe('2026-12-01T18:20:00+00:00')
    expect(enviado.chegouAntes).toBe(false)
    expect(enviado.conferir).toBeNull()
  })

  test('E11 · tela com o preço velho e servidor com o novo: a E12 mostra o do servidor e avisa a diferença', async () => {
    // a leitura do catálogo ainda tem R$ 45, mas o servidor cobrou R$ 55
    vi.mocked(rpc.lojaCatalogo).mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? CATALOGO : rpcLojaExemplo.lojaCatalogo(a)))
    vi.mocked(rpc.lojaCriarPedido).mockResolvedValue(criadoDe(55))
    preparar()
    const { rotaAtual } = await abrir()
    escolher(/Cartão de crédito/)
    fireEvent.click(screen.getByRole('radio', { name: /3x de/ }))
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    const enviado = lerPedidoEnviado('PNZ-1043')!
    expect(enviado.total).toBe(108)
    expect(enviado.itens.find((i) => i.nome.startsWith('Isqueiro'))?.total).toBe(55)
    expect(enviado.totais.subtotal).toBe(106)
    expect(enviado.conferir).toEqual({ totalNaTela: 98, totalDiferente: true, itensDiferentes: false, pagamentoDiferente: false, entregaDiferente: false })
  })

  test('E11 · sem ler o banco o botão não libera (o total ainda pode estar com o preço velho)', async () => {
    let responder: (v: Catalogo) => void = () => {}
    vi.mocked(rpc.lojaCatalogo).mockImplementation((a) => (a.p_ids?.includes('zomo') ? new Promise<Catalogo>((ok) => (responder = ok)) : rpcLojaExemplo.lojaCatalogo(a)))
    preparar()
    renderApp('/loja/pnz/checkout/pagamento')
    await screen.findByRole('heading', { level: 2, name: '3. Pagamento' }, { timeout: 4000 })
    confirmarMaior()
    const botao = screen.getByRole('button', { name: /Confirmar pedido/ })
    expect(botao).toBeDisabled()
    fireEvent.click(botao)
    expect(rpc.lojaCriarPedido).not.toHaveBeenCalled()
    responder(catalogoCom({ macarico: 55 }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirmar pedido/ })).toBeEnabled())
  })

  test('E11 · banco sem resposta: segue com o preço guardado e o servidor confere no fim', async () => {
    vi.mocked(rpc.lojaCatalogo).mockImplementation(async (a) => {
      if (a.p_ids?.includes('zomo')) throw new rpc.ErroRpc('sem_conexao', 'Sem conexão')
      return rpcLojaExemplo.lojaCatalogo(a)
    })
    preparar()
    renderApp('/loja/pnz/checkout/pagamento')
    await screen.findByRole('heading', { level: 2, name: '3. Pagamento' }, { timeout: 4000 })
    await screen.findByText(/Não conseguimos conferir as promoções agora/)
    escolher(/Cartão de crédito/)
    expect(within(resumo()).getByText('R$ 103,00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar pedido/ })).toBeEnabled()
  })
})

describe('E11 · troco recusado pelo servidor (troco_insuficiente)', () => {
  const dinheiroComTroco = (valor: string) => {
    escolher(/Dinheiro/)
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: valor } })
  }

  test('E11 · a recusa aparece no campo do troco, com o foco nele, e não como falha geral', async () => {
    const texto = 'O troco precisa ser para um valor igual ou maior que o total do pedido (R$ 98,00).'
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('troco_insuficiente', texto))
    preparar()
    const { rotaAtual } = await abrir()
    dinheiroComTroco('100')
    confirmarMaior()
    confirmar()
    expect(await screen.findByText(texto)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Troco para quanto?')).toHaveFocus())
    expect(screen.getByLabelText('Troco para quanto?')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(rotaAtual()).toBe('/loja/pnz/checkout/pagamento')
    // recusa de regra: nada a consultar ao tentar de novo, e o botão está liberado
    expect(lerRascunho('pnz')?.envioIncerto).toBe(false)
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '120' } })
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaPedidoPorUuid).not.toHaveBeenCalled()
  })

  test('E11 · troco_invalido também fica no campo', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('troco_invalido', 'Digite só o valor do troco, ex.: 100.'))
    preparar()
    await abrir()
    dinheiroComTroco('100')
    confirmarMaior()
    confirmar()
    expect(await screen.findByText('Digite só o valor do troco, ex.: 100.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

// Pedido que já estava no servidor: Pix, R$ 93,45 (a tela, já no dinheiro, mostra R$ 98,00).
const PEDIDO_PIX = criadoDe(45, { total: 93.45, desconto_pix: 4.55, mensagem_whatsapp: mensagemDoServidor(93.45, 'Pix') })

describe('E11 · pedido em dobro: o servidor decide, a tela pergunta antes de criar outro', () => {
  const uuidsEnviados = () => vi.mocked(rpc.lojaCriarPedido).mock.calls.map((c) => (c[0].p_pedido as { uuid_local: string }).uuid_local)
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  const passarParaDinheiro = () => {
    escolher(/Dinheiro/)
    fireEvent.change(screen.getByLabelText('Troco para quanto?'), { target: { value: '100' } })
  }
  const semConexao = () => new rpc.ErroRpc('sem_conexao', 'Sem conexão com o servidor')

  test('E11 · falha de rede, nada mudou e o servidor não tem o pedido: consulta com o uuid e cria com o mesmo uuid', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    expect(lerRascunho('pnz')?.envioIncerto).toBe(true)
    expect(rpc.lojaPedidoPorUuid).not.toHaveBeenCalled() // no primeiro envio não há o que perguntar
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaPedidoPorUuid).toHaveBeenCalledWith({ p_uuid_local: UUID })
    expect(uuidsEnviados()).toEqual([UUID, UUID])
    expect(lerPedidoEnviado('PNZ-1043')?.chegouAntes).toBe(false)
  })

  test('E11 · mudou o pagamento depois da falha e o pedido já tinha chegado: vai para a E12 com ele, sem criar outro, e avisa a diferença', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue(PEDIDO_PIX)
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar() // Pix; o pedido chegou, a resposta se perdeu
    await screen.findByRole('alert')
    passarParaDinheiro() // a tela agora mostra R$ 98,00
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
    expect(lerPedidoEnviado('PNZ-1043')).toMatchObject({
      total: 93.45,
      chegouAntes: true,
      conferir: { totalNaTela: 98, totalDiferente: true, itensDiferentes: false, pagamentoDiferente: true, entregaDiferente: false },
    })
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toEqual([])
    expect(lerRascunho('pnz')).toBeNull()
  })

  test('E11 · o pedido já tinha chegado e nada mudou: E12 com o aviso "já tinha chegado" e sem diferença', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue(PEDIDO_PIX)
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
    expect(lerPedidoEnviado('PNZ-1043')).toMatchObject({ chegouAntes: true, conferir: null })
  })

  test('E11 · carrinho diferente do pedido que já estava no servidor: a E12 avisa os itens', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue({ ...PEDIDO_PIX, itens: itensDoServidor().slice(0, 4) })
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(lerPedidoEnviado('PNZ-1043')?.conferir).toMatchObject({ itensDiferentes: true })
  })

  test('E11 · retirada na tela e entrega no pedido do servidor: a E12 avisa a entrega', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue(PEDIDO_PIX) // a mensagem tem "*Endereço:*"
    preparar({ entrega: { tipo: 'retirada', horario: 'Hoje, 18h', taxa: 0 } })
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(lerPedidoEnviado('PNZ-1043')?.conferir).toMatchObject({ entregaDiferente: true })
  })

  test('E11 · erro do servidor também deixa o envio incerto, e o aviso diz que repetir não duplica', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent('se o pedido já tiver chegado, ele não sai em dobro')
    expect(lerRascunho('pnz')?.envioIncerto).toBe(true)
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue(PEDIDO_PIX)
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
  })

  test('E11 · recusa de regra (sem_estoque): o servidor desfez tudo, então não consulta e o uuid é o mesmo, mudando ou não', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('sem_estoque', 'Só temos 1 de Isqueiro maçarico Smoking nesta loja.'))
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    expect(lerRascunho('pnz')?.envioIncerto).toBe(false)
    passarParaDinheiro()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaPedidoPorUuid).not.toHaveBeenCalled()
    expect(uuidsEnviados()).toEqual([UUID, UUID])
  })

  test('E11 · a aba pode fechar no meio do envio: enquanto espera a resposta o rascunho já vale como envio incerto', async () => {
    let terminar: (v: Criado) => void = () => {}
    vi.mocked(rpc.lojaCriarPedido).mockImplementation(() => new Promise((ok) => (terminar = ok)))
    preparar()
    await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('button', { name: 'Enviando pedido…' })
    expect(lerRascunho('pnz')?.envioIncerto).toBe(true)
    terminar(CRIADO)
  })

  test('E11 · a consulta ao uuid falha por falta de rede: não cria outro pedido, avisa e tenta a consulta de novo', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    vi.mocked(rpc.lojaPedidoPorUuid).mockRejectedValueOnce(semConexao())
    confirmar()
    await waitFor(() => expect(rpc.lojaPedidoPorUuid).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirmar pedido/ })).toBeEnabled())
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1) // sem saber, não manda outro
    expect(lerRascunho('pnz')?.envioIncerto).toBe(true)
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaPedidoPorUuid).toHaveBeenCalledTimes(2)
    expect(uuidsEnviados()).toEqual([UUID, UUID])
  })

  test('E11 · a consulta devolve um erro que não é de rede (função fora do ar): segue e cria; o servidor trava o resto com uuid_local_em_uso', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(semConexao())
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    await screen.findByRole('alert')
    vi.mocked(rpc.lojaPedidoPorUuid).mockRejectedValueOnce(new rpc.ErroRpc('rpc_inexistente', 'Função não encontrada no servidor'))
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(uuidsEnviados()).toEqual([UUID, UUID])
  })

  test('E11 · uuid_local_em_uso e o pedido anterior existe: "Seu pedido anterior já tinha chegado", E12 com ele, sem criar outro', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('uuid_local_em_uso', 'Este pedido já foi enviado com outros itens ou dados. Consulte o pedido enviado antes de começar outro'))
    vi.mocked(rpc.lojaPedidoPorUuid).mockResolvedValue(PEDIDO_PIX)
    preparar()
    const { rotaAtual } = await abrir()
    passarParaDinheiro()
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(rpc.lojaPedidoPorUuid).toHaveBeenCalledWith({ p_uuid_local: UUID })
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
    expect(lerPedidoEnviado('PNZ-1043')).toMatchObject({ total: 93.45, chegouAntes: true, conferir: { pagamentoDiferente: true } })
    expect(lerRascunho('pnz')).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toEqual([])
  })

  test('E11 · uuid_local_em_uso e o pedido anterior não existe mais: uuid novo, a pessoa confirma de novo e o pedido é criado', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('uuid_local_em_uso', 'Este pedido já foi enviado com outros itens ou dados.'))
    preparar()
    const { rotaAtual } = await abrir()
    confirmarMaior()
    confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não encontramos o seu pedido anterior')
    expect(rotaAtual()).toBe('/loja/pnz/checkout/pagamento')
    const rascunho = lerRascunho('pnz')!
    expect(rascunho.uuidLocal).not.toBe(UUID)
    expect(rascunho.uuidLocal).toMatch(UUID_V4)
    expect(rascunho.envioIncerto).toBe(false)
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toHaveLength(5)
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(uuidsEnviados()).toEqual([UUID, rascunho.uuidLocal])
  })

  test('E11 · uuid_local_em_uso e a consulta cai: não cria outro pedido, avisa, e o uuid fica para a próxima tentativa', async () => {
    vi.mocked(rpc.lojaCriarPedido).mockRejectedValueOnce(new rpc.ErroRpc('uuid_local_em_uso', 'Este pedido já foi enviado com outros itens ou dados.'))
    vi.mocked(rpc.lojaPedidoPorUuid).mockRejectedValueOnce(semConexao())
    preparar()
    await abrir()
    confirmarMaior()
    confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com a loja')
    expect(rpc.lojaCriarPedido).toHaveBeenCalledTimes(1)
    expect(lerRascunho('pnz')?.uuidLocal).toBe(UUID)
  })

  test('E11 · sem falha antes, o uuid do rascunho vale mesmo depois de mudar a forma de pagamento, e não há consulta', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    escolher(/Cartão de débito/)
    confirmarMaior()
    confirmar()
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/pedido/PNZ-1043'))
    expect(uuidsEnviados()).toEqual([UUID])
    expect(rpc.lojaPedidoPorUuid).not.toHaveBeenCalled()
  })
})
