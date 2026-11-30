import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { renderApp, renderComRoteador } from '@testes/unit/utilitarios/render'
import { CHAVES } from './armazenamento'
import { lerHashAntigo, normalizarSlug, siglaDoCaminho, slugDe } from './caminhos'
import { ProvedorLoja, useLoja, type ContextoLoja } from './contexto'
import { situacaoHorario } from './horario'
import { tipoDaTela } from './moldura'

const IDADE_OK = JSON.stringify({ confirmadaEm: '2026-12-01T13:00:00.000Z' })

function preparar({ idade = true, sigla }: { idade?: boolean; sigla?: string } = {}) {
  if (idade) localStorage.setItem(CHAVES.idade, IDADE_OK)
  if (sigla) localStorage.setItem(CHAVES.sigla, JSON.stringify(sigla))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('moldura da loja: portaria', () => {
  test('moldura-loja · tipo de tela pelo código: E01, E02, vitrine e áreas C/O', () => {
    expect(tipoDaTela('E01')).toBe('idade')
    expect(tipoDaTela('E02')).toBe('escolha')
    expect(tipoDaTela('E03')).toBe('vitrine')
    expect(tipoDaTela('E15')).toBe('vitrine')
    expect(tipoDaTela('LOJA-404')).toBe('vitrine')
    expect(tipoDaTela('C01')).toBe('area')
    expect(tipoDaTela('O04')).toBe('area')
  })

  test('moldura-loja · sigla inválida volta para a escolha da loja', async () => {
    preparar()
    const { rotaAtual } = renderApp('/loja/xyz/categoria/sedas')
    await waitFor(() => expect(rotaAtual()).toBe('/loja'))
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
  })

  test('moldura-loja · com loja na URL mostra topo, categorias, rodapé e WhatsApp da loja', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/nao-existe')
    const topo = await screen.findByRole('banner')
    expect(within(topo).getByRole('link', { name: /Comprando em Petrolina/ })).toHaveAttribute('href', '/loja?trocar=1')
    expect(within(topo).getByRole('searchbox', { name: 'Buscar produtos' })).toBeInTheDocument()
    expect(within(topo).getByRole('link', { name: 'Sedas' })).toHaveAttribute('href', '/loja/pnz/categoria/sedas')
    expect(within(topo).getByRole('link', { name: 'Ofertas' })).toHaveAttribute('href', '/loja/pnz/categoria/ofertas')
    expect(within(topo).getByRole('link', { name: /Sou colaborador/ })).toHaveAttribute('href', '/loja/colaborador')
    expect(await screen.findByRole('heading', { name: /sumiu na fumaça/i })).toBeInTheDocument()
    const whats = screen.getByRole('link', { name: 'Falar no WhatsApp da loja PNZ' })
    expect(whats.getAttribute('href')).toContain('phone=5587988257595')
    const rodape = screen.getByRole('contentinfo')
    expect(within(rodape).getByRole('link', { name: 'Trocas e devoluções' })).toHaveAttribute('href', '/loja/pnz/ajuda/trocas')
    expect(within(rodape).getByText(/Smoke House LEM/)).toBeInTheDocument()
  })

  test('moldura-loja · rodapé sem boleto (P7)', async () => {
    preparar({ sigla: 'lem' })
    renderApp('/loja/lem/x')
    const rodape = await screen.findByRole('contentinfo')
    expect(within(rodape).queryByText(/boleto/i)).toBeNull()
    expect(within(rodape).getByText('PIX')).toBeInTheDocument()
  })

  test('moldura-loja · busca do topo leva para /loja/<sigla>/busca?q=', async () => {
    preparar({ sigla: 'pnz' })
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const campo = await screen.findByRole('searchbox', { name: 'Buscar produtos' })
    fireEvent.change(campo, { target: { value: 'seda zomo' } })
    fireEvent.submit(campo.closest('form')!)
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/busca?q=seda%20zomo'))
  })

  test('moldura-loja · busca vazia não sai da página', async () => {
    preparar({ sigla: 'pnz' })
    const { rotaAtual } = renderApp('/loja/pnz/x')
    const campo = await screen.findByRole('searchbox', { name: 'Buscar produtos' })
    fireEvent.submit(campo.closest('form')!)
    expect(rotaAtual()).toBe('/loja/pnz/x')
  })

  test('moldura-loja · "Todas categorias" abre e fecha o painel de categorias', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/x')
    const botao = await screen.findByRole('button', { name: 'Todas categorias' })
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'false')
  })

  test('moldura-loja · "Minha conta" avisa que chega numa próxima etapa', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz/x')
    fireEvent.click(await screen.findByRole('button', { name: /Minha conta/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Minha conta chega numa próxima etapa')
  })
})

describe('moldura da loja: link do colaborador', () => {
  test('moldura-loja · ?colaborador=carla fica guardado com a loja do link', async () => {
    preparar({ sigla: 'pnz' })
    renderApp('/loja/pnz?colaborador=Carla')
    await screen.findByRole('banner')
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(CHAVES.colaborador)!)).toMatchObject({ slug: 'carla', sigla: 'pnz' }))
  })

  test('moldura-loja · link antigo #pnz-vendedor-carla vira /loja/pnz?colaborador=carla', async () => {
    preparar()
    const { rotaAtual } = renderApp('/loja#pnz-vendedor-carla')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz?colaborador=carla'))
    expect(JSON.parse(sessionStorage.getItem(CHAVES.colaborador)!)).toMatchObject({ slug: 'carla', sigla: 'pnz' })
  })

  test('moldura-loja · abrir outra loja esquece o colaborador da loja anterior', async () => {
    preparar({ sigla: 'lem' })
    sessionStorage.setItem(CHAVES.colaborador, JSON.stringify({ slug: 'carla', sigla: 'pnz', recebidoEm: '2026-12-01T13:00:00Z' }))
    renderApp('/loja/lem')
    await screen.findByRole('banner')
    await waitFor(() => expect(sessionStorage.getItem(CHAVES.colaborador)).toBeNull())
  })

  test('moldura-loja · links do protótipo: #lem, #colaborador, #donos e lixo', () => {
    expect(lerHashAntigo('#lem')).toEqual({ tipo: 'loja', sigla: 'lem', colaborador: null })
    expect(lerHashAntigo('#pnz-vendedor-joao')).toEqual({ tipo: 'loja', sigla: 'pnz', colaborador: 'joao' })
    expect(lerHashAntigo('#colaborador')).toEqual({ tipo: 'area', para: '/loja/colaborador' })
    expect(lerHashAntigo('#donos')).toEqual({ tipo: 'area', para: '/loja/donos' })
    expect(lerHashAntigo('#sobre')).toBeNull()
    expect(normalizarSlug('João')).toBe('joao')
    expect(normalizarSlug('<script>')).toBeNull()
  })
})

describe('moldura da loja: contexto', () => {
  let ctx: ContextoLoja
  function Espia() {
    ctx = useLoja()
    return <output data-testid="qtd">{ctx.carrinho.quantidade}</output>
  }

  test('moldura-loja · carrinho soma, altera, remove e guarda por loja', async () => {
    renderComRoteador(
      <ProvedorLoja>
        <Espia />
      </ProvedorLoja>,
      { url: '/loja/pnz', caminho: '/loja/:sigla' },
    )
    act(() => ctx.carrinho.adicionar({ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5 }))
    act(() => ctx.carrinho.adicionar({ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5 }, 2))
    act(() => ctx.carrinho.adicionar({ produtoId: '30', nome: 'Piteira de vidro 6 mm', preco: 25 }))
    expect(ctx.carrinho.quantidade).toBe(4)
    expect(ctx.carrinho.subtotal).toBe(40)
    act(() => ctx.carrinho.alterar('1', 1))
    expect(ctx.carrinho.subtotal).toBe(30)
    act(() => ctx.carrinho.remover('30'))
    expect(ctx.carrinho.itens).toEqual([{ produtoId: '1', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 1 }])
    expect(JSON.parse(localStorage.getItem(CHAVES.carrinho('pnz'))!)).toHaveLength(1)
    expect(localStorage.getItem(CHAVES.carrinho('lem'))).toBeNull()
  })

  test('moldura-loja · confirmar idade grava no localStorage', () => {
    renderComRoteador(
      <ProvedorLoja>
        <Espia />
      </ProvedorLoja>,
      { url: '/loja', caminho: '/loja' },
    )
    expect(ctx.idadeConfirmada).toBe(false)
    act(() => ctx.confirmarIdade())
    expect(ctx.idadeConfirmada).toBe(true)
    expect(JSON.parse(localStorage.getItem(CHAVES.idade)!).confirmadaEm).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })
})

describe('moldura da loja: utilitários', () => {
  test('moldura-loja · sigla do caminho só aceita pnz e lem', () => {
    expect(siglaDoCaminho('/loja/pnz/categoria/sedas')).toBe('pnz')
    expect(siglaDoCaminho('/loja/LEM')).toBe('lem')
    expect(siglaDoCaminho('/loja/idade')).toBeNull()
    expect(siglaDoCaminho('/loja')).toBeNull()
    expect(slugDe('Tattoo Supply')).toBe('tattoo-supply')
    expect(slugDe('Acessórios')).toBe('acessorios')
  })

  test('moldura-loja · horário: PNZ aberta às 10h, fechada às 23h30 e antes das 8h', () => {
    const pnz = { semana: [8, 23] as [number, number], domingo: [10, 22] as [number, number] }
    expect(situacaoHorario(pnz, new Date('2026-12-01T10:00:00-03:00'))).toEqual({ aberta: true, texto: 'Aberto até 23h' })
    expect(situacaoHorario(pnz, new Date('2026-12-01T23:30:00-03:00'))).toEqual({ aberta: false, texto: 'Fechado · abre amanhã às 08h' })
    expect(situacaoHorario(pnz, new Date('2026-12-01T07:00:00-03:00'))).toEqual({ aberta: false, texto: 'Fechado · abre às 08h' })
    // sábado 23h30: abre no domingo às 10h
    expect(situacaoHorario(pnz, new Date('2026-12-05T23:30:00-03:00')).texto).toBe('Fechado · abre amanhã às 10h')
  })

  test('moldura-loja · horário: LEM fecha à meia-noite ("Aberto até 00h")', () => {
    const lem = { semana: [8, 24] as [number, number], domingo: [10, 22] as [number, number] }
    expect(situacaoHorario(lem, new Date('2026-12-01T23:30:00-03:00')).texto).toBe('Aberto até 00h')
  })
})
