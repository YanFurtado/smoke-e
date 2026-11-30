import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '../../_moldura/armazenamento'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('E02 · Escolha da loja', () => {
  test('E02 · mostra LEM e depois PNZ, com nota, avaliações, endereço e horário', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T10:00:00-03:00'))
    renderApp('/loja')
    const lem = await screen.findByRole('button', { name: /Comprar na LEM/ })
    const pnz = screen.getByRole('button', { name: /Comprar na PNZ/ })
    expect(lem.compareDocumentPosition(pnz) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(lem).getByText('Luís Eduardo Magalhães · BA')).toBeInTheDocument()
    expect(within(lem).getByText(/5,0 · 58 avaliações/)).toBeInTheDocument()
    expect(within(lem).getByText('Av. Juscelino Kubitschek, 2063')).toBeInTheDocument()
    expect(within(lem).getByText('Aberto até 00h')).toBeInTheDocument()
    expect(within(pnz).getByText(/4,6 · 88 avaliações/)).toBeInTheDocument()
    expect(within(pnz).getByText('13 anos no Centro · entrega em 20 a 60 min')).toBeInTheDocument()
    expect(within(pnz).getByText('Aberto até 23h')).toBeInTheDocument()
    expect(screen.getByText('Dá para trocar de loja depois, no topo do site')).toBeInTheDocument()
  })

  test('E02 · escolher PNZ grava a loja e abre /loja/pnz com o topo da loja', async () => {
    const { rotaAtual } = renderApp('/loja')
    fireEvent.click(await screen.findByRole('button', { name: /Comprar na PNZ/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
    expect(JSON.parse(localStorage.getItem(CHAVES.sigla)!)).toBe('pnz')
    expect(await screen.findByRole('link', { name: /Comprando em Petrolina/ })).toBeInTheDocument()
  })

  test('E02 · com loja salva, /loja vai direto para o início dela', async () => {
    localStorage.setItem(CHAVES.sigla, JSON.stringify('lem'))
    const { rotaAtual } = renderApp('/loja')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/lem'))
  })

  test('E02 · /loja?trocar=1 mostra a escolha com a loja atual em destaque e Esc volta para ela', async () => {
    localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
    const { rotaAtual } = renderApp('/loja?trocar=1')
    expect(await screen.findByRole('button', { name: /Comprar na PNZ/ })).toHaveClass('border-loja-verde')
    expect(screen.getByRole('link', { name: 'Continuar comprando em Petrolina' })).toHaveAttribute('href', '/loja/pnz')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
  })

  test('E02 · trocar para LEM esquece o colaborador do link da PNZ', async () => {
    localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
    sessionStorage.setItem(CHAVES.colaborador, JSON.stringify({ slug: 'carla', sigla: 'pnz', recebidoEm: '2026-12-01T13:00:00Z' }))
    const { rotaAtual } = renderApp('/loja?trocar=1')
    fireEvent.click(await screen.findByRole('button', { name: /Comprar na LEM/ }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/lem'))
    expect(sessionStorage.getItem(CHAVES.colaborador)).toBeNull()
    expect(JSON.parse(localStorage.getItem(CHAVES.sigla)!)).toBe('lem')
  })

  test('E02 · voltar para a mesma loja mantém o colaborador do link', async () => {
    localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
    sessionStorage.setItem(CHAVES.colaborador, JSON.stringify({ slug: 'carla', sigla: 'pnz', recebidoEm: '2026-12-01T13:00:00Z' }))
    renderApp('/loja?trocar=1')
    fireEvent.click(await screen.findByRole('button', { name: /Comprar na PNZ/ }))
    await screen.findByRole('banner')
    expect(JSON.parse(sessionStorage.getItem(CHAVES.colaborador)!)).toMatchObject({ slug: 'carla' })
  })

  test('E02 · loja fechada mostra quando abre', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T23:30:00-03:00'))
    renderApp('/loja')
    const pnz = await screen.findByRole('button', { name: /Comprar na PNZ/ })
    expect(within(pnz).getByText('Fechado · abre amanhã às 08h')).toBeInTheDocument()
  })
})
