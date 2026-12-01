import { configure, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '../../_moldura/armazenamento'
import { CHAVE_ATRIBUICAO } from '../E15'

// renderApp carrega as telas sob demanda (lazy); com a suíte inteira rodando, 1 s de espera não basta
configure({ asyncUtilTimeout: 5000 })

// leituras públicas da loja (lojaLojas, lojaCategorias, lojaCatalogo) com os dados de exemplo
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../../_moldura/exemplos-rpc')).rpcLojaExemplo }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

const pergunta = () => screen.findByRole('heading', { name: /Você tem 18 anos ou mais\?/i })

describe('E01 · Confirmação de idade', () => {
  test.each(['/loja', '/loja/pnz', '/loja/lem/categoria/sedas', '/loja/pnz/ajuda/trocas'])(
    'E01 · sem 18+ confirmado, %s mostra a pergunta e não muda a URL',
    async (url) => {
      const { rotaAtual } = renderApp(url)
      expect(await pergunta()).toBeInTheDocument()
      expect(screen.queryByRole('banner')).toBeNull()
      expect(rotaAtual()).toBe(url)
    },
  )

  test('E01 · "Sim, tenho 18+" grava a confirmação e mostra a escolha da loja', async () => {
    renderApp('/loja')
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, tenho 18+' }))
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CHAVES.idade)!).confirmadaEm).toBeTruthy()
  })

  test('E01 · depois do Sim, o endereço pedido abre na loja dele', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/qualquer?x=1')
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, tenho 18+' }))
    expect(await screen.findByRole('banner')).toBeInTheDocument()
    expect(rotaAtual()).toBe('/loja/pnz/qualquer?x=1')
  })

  test('E01 · link do colaborador sem 18+: grava a atribuição, pede a idade e depois mostra a faixa', async () => {
    const { rotaAtual } = renderApp('/loja/pnz/v/carla')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
    expect(await pergunta()).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CHAVE_ATRIBUICAO)!)).toMatchObject({ nome: 'Carla', sigla: 'pnz' })
    fireEvent.click(screen.getByRole('button', { name: 'Sim, tenho 18+' }))
    expect(await screen.findByRole('region', { name: 'Atendimento: Carla' })).toBeInTheDocument()
  })

  test('E01 · "Não" avisa que o acesso não é permitido e não libera a loja', async () => {
    renderApp('/loja')
    fireEvent.click(await screen.findByRole('button', { name: 'Não' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Acesso não permitido para menores de 18 anos.')
    expect(localStorage.getItem(CHAVES.idade)).toBeNull()
    expect(await pergunta()).toBeInTheDocument()
  })

  test.each(['s', 'S', 'Enter'])('E01 · tecla %s responde Sim', async (tecla) => {
    renderApp('/loja')
    await pergunta()
    fireEvent.keyDown(document.body, { key: tecla })
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
  })

  test.each(['n', 'N', 'Escape'])('E01 · tecla %s responde Não', async (tecla) => {
    renderApp('/loja')
    await pergunta()
    fireEvent.keyDown(document.body, { key: tecla })
    expect(screen.getByRole('alert')).toHaveTextContent('Acesso não permitido')
    expect(localStorage.getItem(CHAVES.idade)).toBeNull()
  })

  test('E01 · na rota /loja/idade, o Sim leva para a escolha da loja', async () => {
    const { rotaAtual } = renderApp('/loja/idade')
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, tenho 18+' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja'))
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
  })

  test('E01 · confirmação guardada: a pergunta não volta na próxima visita', async () => {
    localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00Z' }))
    renderApp('/loja')
    expect(await screen.findByText('Escolha a sua')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /18 anos/i })).toBeNull()
  })
})
