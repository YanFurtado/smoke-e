import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { calcularTotais as totaisE09 } from '../../checkout/E09/totais'
import { CHAVES } from '../../_moldura/armazenamento'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { calcularTotais } from '../../_moldura/totais'
import { montarLinhas, promoDoCarrinho, situacaoDe, totaisDoCarrinho } from './linhas'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo }))

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
const CARRINHO = [
  { produtoId: id(1), nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: id(4), nome: 'Seda Papelito King Size Brown Large', preco: 7, quantidade: 1 },
  { produtoId: id(6), nome: 'Seda Bem Bolado KS Large Hemp', preco: 8, quantidade: 1 },
]

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  localStorage.setItem(CHAVES.carrinho('pnz'), JSON.stringify(CARRINHO))
})

async function abrirPainel() {
  renderApp('/loja/pnz/x')
  fireEvent.click(await screen.findByRole('button', { name: /Carrinho, 4 itens/ }))
  return screen.findByRole('dialog', { name: /Seu carrinho/i })
}

describe('E08 · Carrinho', () => {
  test('E08 · painel com 3 linhas, 3 por 2 aplicado e total no Pix (sem boleto)', async () => {
    const painel = await abrirPainel()
    const lista = await within(painel).findByRole('list', { name: 'Itens do carrinho' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(3)
    expect(within(painel).getByText(/Promoção 3 por 2 aplicada\. Leve mais 2 produtos/)).toBeInTheDocument()
    const resumo = within(painel).getAllByRole('definition').map((d) => d.textContent?.replace(/\s/g, ' '))
    expect(resumo).toEqual(expect.arrayContaining(['R$ 25,00', '−R$ 5,00', 'R$ 20,00', 'R$ 19,00 pagando no Pix']))
    expect(painel).not.toHaveTextContent(/boleto/i)
  })

  test('E08 · "+" soma uma unidade e "−" na última tira o item', async () => {
    const painel = await abrirPainel()
    fireEvent.click(await within(painel).findByRole('button', { name: 'Mais uma unidade de Seda Papelito King Size Brown Large' }))
    expect(within(painel).getByRole('group', { name: 'Quantidade de Seda Papelito King Size Brown Large' })).toHaveTextContent('2')
    fireEvent.click(within(painel).getByRole('button', { name: 'Tirar Seda Bem Bolado KS Large Hemp do carrinho' }))
    await waitFor(() => expect(within(painel).getAllByRole('listitem')).toHaveLength(2))
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toHaveLength(2)
  })

  test('E08 · "Finalizar pedido" fecha o painel e abre o checkout', async () => {
    const painel = await abrirPainel()
    fireEvent.click(await within(painel).findByRole('button', { name: 'Finalizar pedido' }))
    await waitFor(() => expect(window.location.pathname).toBe('/loja/pnz/checkout'))
  })

  test('E08 · vinho esgotado na PNZ: aviso, fora da conta e "Finalizar" travado até tirar', async () => {
    localStorage.setItem(CHAVES.carrinho('pnz'), JSON.stringify([...CARRINHO, { produtoId: id(31), nome: 'Vinho tinto seco 750 ml', preco: 59, quantidade: 1 }]))
    renderApp('/loja/pnz/x')
    fireEvent.click(await screen.findByRole('button', { name: /Carrinho, 5 itens/ }))
    const painel = await screen.findByRole('dialog', { name: /Seu carrinho/i })
    expect(await within(painel).findByText(/Esgotado na loja PNZ/)).toBeInTheDocument()
    expect(within(painel).getByRole('button', { name: 'Finalizar pedido' })).toBeDisabled()
    fireEvent.click(within(painel).getByRole('button', { name: 'Tirar do carrinho' }))
    await waitFor(() => expect(within(painel).getByRole('button', { name: 'Finalizar pedido' })).toBeEnabled())
  })

  test('E08 · página /loja/pnz/carrinho', async () => {
    renderApp('/loja/pnz/carrinho')
    expect(await screen.findByRole('heading', { level: 1, name: /Seu carrinho/i })).toBeInTheDocument()
    expect(await screen.findByText('R$ 19,00 pagando no Pix')).toBeInTheDocument()
  })

  test('E08 · carrinho vazio', async () => {
    localStorage.removeItem(CHAVES.carrinho('pnz'))
    renderApp('/loja/pnz/carrinho')
    expect(await screen.findByText('Seu carrinho está vazio.')).toBeInTheDocument()
  })
})

describe('E08 · regras', () => {
  const prod = (n: number, preco: number, extra: Partial<ProdutoVitrine> = {}): ProdutoVitrine => ({
    id: id(n),
    nome: `p${n}`,
    marca: '',
    categoriaId: null,
    categoria: null,
    preco,
    precoPix: preco,
    disponivel: 20,
    destaque: false,
    promo3por2: true,
    ...extra,
  })

  test('E08 · situação: últimas unidades, acima do disponível, esgotado, fora do site', () => {
    expect(situacaoDe(1, prod(1, 5, { disponivel: 4 }))).toBe('poucas')
    expect(situacaoDe(5, prod(1, 5, { disponivel: 4 }))).toBe('acima')
    expect(situacaoDe(1, prod(1, 5, { disponivel: 0 }))).toBe('esgotado')
    expect(situacaoDe(1, null)).toBe('fora')
  })

  test('E08 · as contas batem com as da E09 (3 por 2 e Pix)', () => {
    const regras = { promo3por2: true, descontoPixPct: 5 }
    const linhas = montarLinhas(CARRINHO, [prod(1, 5), prod(4, 7), prod(6, 8)], true)
    const conta = totaisDoCarrinho(linhas, regras)
    const itens = linhas.map((l) => ({ produtoId: l.item.produtoId, preco: l.preco, quantidade: l.item.quantidade, promocao3por2: true }))
    expect(conta).toEqual(totaisE09(itens, regras))
    expect(calcularTotais(itens, regras)).toEqual(totaisE09(itens, regras))
    expect(conta).toMatchObject({ subtotal: 25, promocao: 5, total: 20, totalPix: 19 })
  })

  test('E08 · preço do banco vale sobre o guardado e 3 por 2 desligado na loja não desconta', () => {
    const linhas = montarLinhas([{ produtoId: id(1), nome: 'x', preco: 4, quantidade: 3 }], [prod(1, 5)], false)
    expect(linhas[0].preco).toBe(5)
    expect(totaisDoCarrinho(linhas, { promo3por2: false, descontoPixPct: 5 })).toMatchObject({ subtotal: 15, promocao: 0, totalPix: 14.25 })
  })

  test('E08 · quantas faltam para a próxima de graça', () => {
    const l = (q: number) => montarLinhas([{ produtoId: id(1), nome: 'x', preco: 5, quantidade: q }], [prod(1, 5)], true)
    expect(promoDoCarrinho(l(2))).toEqual({ unidades: 2, gratis: 0, faltam: 1 })
    expect(promoDoCarrinho(l(3))).toEqual({ unidades: 3, gratis: 1, faltam: 0 })
    expect(promoDoCarrinho(l(4))).toEqual({ unidades: 4, gratis: 1, faltam: 2 })
  })
})
