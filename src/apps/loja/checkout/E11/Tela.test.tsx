import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '@/apps/loja/_moldura/armazenamento'
import * as rpc from '@/lib/rpc'
import { rpcLojaExemplo } from '@/apps/loja/_moldura/exemplos-rpc'
import { lerValor, rotuloPagamento } from '../_comum/pagamento'
import { lerPedidoEnviado } from '../_comum/pedido'
import { gravarRascunho, lerRascunho, novoRascunho, type EntregaRascunho } from '../_comum/rascunho'
import rota from './rota'

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  // dados completos da moldura (lojas, categorias, catálogo); o teste só troca o que precisa
  return { ...real, ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo, lojaCatalogo: vi.fn(), lojaCriarPedido: vi.fn() }
})

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'papelito', nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: 'lion', nome: 'Lion Rolling Circus KS Alfafa', preco: 9, quantidade: 1 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
  { produtoId: 'piteira', nome: 'Piteira de vidro 6 mm', preco: 25, quantidade: 1 },
]
const linha = (id: string, promo: boolean) => ({ id, marca: id, promocao_3por2: promo, disponivel: 10 })
const CATALOGO = [linha('zomo', true), linha('papelito', true), linha('lion', true), linha('macarico', false), linha('piteira', false)] as unknown as Awaited<
  ReturnType<typeof rpc.lojaCatalogo>
>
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

const CRIADO = { pedido_id: 'p1', codigo: 'PNZ-1043', total: 98, mensagem_whatsapp: '*Pedido PNZ-1043* · Smoke House PNZ', whatsapp_loja: '5587988257595' }

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(rpc.lojaCatalogo).mockReset().mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? CATALOGO : rpcLojaExemplo.lojaCatalogo(a)))
  vi.mocked(rpc.lojaCriarPedido).mockReset().mockResolvedValue(CRIADO)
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
    expect(lerPedidoEnviado('PNZ-1043')).toMatchObject({ codigo: 'PNZ-1043', total: 98, whatsappLoja: '5587988257595', pagamento: { forma: 'credito', parcelas: 3 } })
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
