import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderTela } from '@testes/unit/utilitarios/render'
import { CHAVE_ATRIBUICAO, gravarAtribuicao, lerAtribuicao, VALIDADE_DIAS } from './atribuicao'
import { FaixaColaborador } from './FaixaColaborador'
import rota from './rota'
import * as rpc from './stub-rpc'

vi.mock('./stub-rpc', { spy: true })

const guardada = () => JSON.parse(localStorage.getItem(CHAVE_ATRIBUICAO) ?? 'null')

async function abrirLink(url: string) {
  const r = renderTela(rota, { url })
  await waitFor(() => expect(r.rotaAtual()).not.toBe(url))
  return r
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.mocked(rpc.colaboradorDoLink).mockClear())

describe('E15 · Link do colaborador', () => {
  test('E15 · rota /loja/<sigla>/v/<colaborador> é pública', () => {
    expect(rota.app).toBe('loja')
    expect(rota.caminho).toBe(':sigla/v/:colaborador')
    expect(rota.permissao).toBeUndefined()
  })

  test('E15 · link da Carla na PNZ grava a atribuição e cai na vitrine da PNZ', async () => {
    const { rotaAtual } = await abrirLink('/loja/pnz/v/carla')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(rpc.colaboradorDoLink).toHaveBeenCalledWith('PNZ', 'carla')
    expect(guardada()).toMatchObject({ id: '00000000-0000-4000-8000-00000000c001', nome: 'Carla', sigla: 'pnz' })
    expect(lerAtribuicao('pnz')?.nome).toBe('Carla')
  })

  test('E15 · link com maiúsculas também vale (/loja/PNZ/v/Carla)', async () => {
    const { rotaAtual } = await abrirLink('/loja/PNZ/v/Carla')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(guardada()).toMatchObject({ nome: 'Carla', sigla: 'pnz' })
  })

  test('E15 · colaborador inexistente cai na vitrine sem atribuição e apaga a anterior', async () => {
    gravarAtribuicao({ id: 'x', nome: 'João', sigla: 'pnz' })
    const { rotaAtual } = await abrirLink('/loja/pnz/v/fulano')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(guardada()).toBeNull()
  })

  test('E15 · colaborador inativo cai na vitrine sem atribuição', async () => {
    const { rotaAtual } = await abrirLink('/loja/pnz/v/rafa')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(rpc.colaboradorDoLink).toHaveBeenCalledWith('PNZ', 'rafa')
    expect(guardada()).toBeNull()
  })

  test('E15 · colaborador de outra loja não vale (Bia é da LEM)', async () => {
    const { rotaAtual } = await abrirLink('/loja/pnz/v/bia')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(guardada()).toBeNull()
  })

  test('E15 · Bia na LEM vale e cai na vitrine da LEM', async () => {
    const { rotaAtual } = await abrirLink('/loja/lem/v/bia')
    expect(rotaAtual()).toBe('/loja/lem')
    expect(guardada()).toMatchObject({ nome: 'Bia', sigla: 'lem' })
  })

  test('E15 · loja desconhecida vai para a escolha da loja, sem consultar o banco', async () => {
    const { rotaAtual } = await abrirLink('/loja/xyz/v/carla')
    expect(rotaAtual()).toBe('/loja')
    expect(rpc.colaboradorDoLink).not.toHaveBeenCalled()
    expect(guardada()).toBeNull()
  })

  test('E15 · link fora do formato não consulta o banco e segue sem atribuição', async () => {
    const { rotaAtual } = await abrirLink('/loja/pnz/v/carla%3Cscript%3E')
    expect(rotaAtual()).toBe('/loja/pnz')
    expect(rpc.colaboradorDoLink).not.toHaveBeenCalled()
    expect(guardada()).toBeNull()
  })

  test('E15 · banco sem resposta: vitrine sem atribuição', async () => {
    vi.mocked(rpc.colaboradorDoLink).mockRejectedValueOnce(new Error('rede'))
    gravarAtribuicao({ id: 'x', nome: 'João', sigla: 'pnz' })
    const { rotaAtual } = await abrirLink('/loja/pnz/v/carla')
    expect(rotaAtual()).toBe('/loja/pnz')
    await waitFor(() => expect(guardada()).toBeNull())
  })

  test('E15 · o último link aberto vale', async () => {
    await abrirLink('/loja/pnz/v/carla')
    await abrirLink('/loja/pnz/v/joao')
    expect(lerAtribuicao('pnz')?.nome).toBe('João')
  })

  test('E15 · atribuição só vale na loja do link', () => {
    gravarAtribuicao({ id: 'c', nome: 'Carla', sigla: 'pnz' })
    expect(lerAtribuicao('pnz')?.nome).toBe('Carla')
    expect(lerAtribuicao('lem')).toBeNull()
  })

  test(`E15 · atribuição vale ${VALIDADE_DIAS} dias e depois some`, () => {
    const aberto = new Date('2026-12-01T10:00:00-03:00')
    gravarAtribuicao({ id: 'c', nome: 'Carla', sigla: 'pnz' }, aberto)
    expect(lerAtribuicao('pnz', new Date('2026-12-08T09:59:00-03:00'))?.nome).toBe('Carla')
    expect(lerAtribuicao('pnz', new Date('2026-12-08T10:01:00-03:00'))).toBeNull()
    expect(guardada()).toBeNull()
  })

  test('E15 · dado estragado no navegador é ignorado', () => {
    localStorage.setItem(CHAVE_ATRIBUICAO, '{quebrado')
    expect(lerAtribuicao('pnz')).toBeNull()
    localStorage.setItem(CHAVE_ATRIBUICAO, JSON.stringify({ nome: 'Carla' }))
    expect(lerAtribuicao('pnz')).toBeNull()
  })
})

describe('E15 · Faixa do colaborador', () => {
  test('E15 · sem atribuição a faixa não aparece', () => {
    const { container } = render(<FaixaColaborador sigla="pnz" />)
    expect(container).toBeEmptyDOMElement()
  })

  test('E15 · com atribuição mostra quem atende e a loja', () => {
    gravarAtribuicao({ id: 'c', nome: 'Carla', sigla: 'pnz' })
    render(<FaixaColaborador sigla="pnz" />)
    const faixa = screen.getByRole('region', { name: 'Atendimento: Carla' })
    expect(faixa).toHaveTextContent('Você está comprando pelo link de Carla')
    expect(faixa).toHaveTextContent('A venda fica registrada para quem te atendeu · Smoke House PNZ · Petrolina · PE')
  })

  test('E15 · na outra loja a faixa não aparece', () => {
    gravarAtribuicao({ id: 'c', nome: 'Carla', sigla: 'pnz' })
    const { container } = render(<FaixaColaborador sigla="lem" />)
    expect(container).toBeEmptyDOMElement()
  })

  test('E15 · a faixa aparece quando o link é aberto com a página já na tela', () => {
    render(<FaixaColaborador sigla="pnz" />)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    act(() => {
      gravarAtribuicao({ id: 'j', nome: 'João', sigla: 'pnz' })
    })
    expect(screen.getByRole('region', { name: 'Atendimento: João' })).toBeInTheDocument()
  })
})
