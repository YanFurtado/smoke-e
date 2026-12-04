import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderTela } from '@testes/unit/utilitarios/render'
import { ErroRpc } from '@/lib/rpc'
import { caminhoColaborador } from '../_comum/caminhos'
import { CHAVE_AVISO, CHAVE_PERFIS, CHAVE_SESSAO, encerrarLocal, gravarSessao, lerPerfis, lerSessao, lembrarPerfil, type SessaoColaborador } from '../_comum/sessao'
import rota from './rota'

const rpc = vi.hoisted(() => ({
  colaboradorEntrar: vi.fn(),
  colaboradorSair: vi.fn(async () => undefined),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<Record<string, unknown>>()), ...rpc }))

const DAQUI_A_12H = () => new Date(Date.now() + 12 * 3600_000).toISOString()
const RESPOSTA = () => ({
  sessao: '5f0c2c9e-0000-4000-8000-0000000000a1',
  expira_em: DAQUI_A_12H(),
  colaborador_id: '00000000-0000-4000-8000-00000000c001',
  nome: 'Carla',
  loja: 'PNZ',
  slug: 'carla',
  erro: '',
})
const SESSAO: SessaoColaborador = { token: 'abc', expiraEm: DAQUI_A_12H(), id: 'c1', nome: 'Carla', slug: 'carla', sigla: 'pnz' }

async function abrir(opcoes: Parameters<typeof renderTela>[1] = {}) {
  const r = renderTela(rota, opcoes)
  await screen.findByRole('heading', { level: 1 })
  return r
}

const campoPin = () => screen.getByLabelText(/^PIN/) as HTMLInputElement
const digitar = (v: string) => fireEvent.change(campoPin(), { target: { value: v } })
const botaoEntrar = () => screen.getByRole('button', { name: /^Entrar|Entrando/ })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  rpc.colaboradorEntrar.mockReset()
  rpc.colaboradorSair.mockClear()
})

describe('C01 · Entrar (PIN)', () => {
  test('C01 · rota /loja/colaborador, pública e fora da pergunta de idade', () => {
    expect(rota.codigo).toBe('C01')
    expect(rota.caminho).toBe('colaborador')
    expect(rota.permissao).toBeUndefined()
    expect(caminhoColaborador.entrar).toBe('/loja/colaborador')
  })

  test('C01 · primeiro acesso: escolhe a loja, digita o usuário e o PIN', async () => {
    await abrir()
    expect(screen.getByRole('heading', { level: 1, name: /Área do colaborador/i })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /PNZ/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /LEM/ })).not.toBeChecked()
    expect(screen.getByLabelText('Usuário')).toBeInTheDocument()
    expect(botaoEntrar()).toBeDisabled()
  })

  test('C01 · entra com loja, usuário e PIN: chama colaborador_entrar e guarda só o token, com validade', async () => {
    rpc.colaboradorEntrar.mockResolvedValue(RESPOSTA()) // o wrapper devolve a linha da RPC
    const { rotaAtual } = await abrir()
    fireEvent.click(screen.getByRole('radio', { name: /LEM/ }))
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: ' Carla ' } })
    digitar('1234')
    fireEvent.click(botaoEntrar())
    await waitFor(() => expect(rotaAtual()).toBe(caminhoColaborador.inicio))
    expect(rpc.colaboradorEntrar).toHaveBeenCalledWith({ p_loja: 'LEM', p_colaborador: 'carla', p_pin: '1234' })
    const sessao = lerSessao()
    expect(sessao).toMatchObject({ token: '5f0c2c9e-0000-4000-8000-0000000000a1', nome: 'Carla', slug: 'carla', sigla: 'pnz' })
    expect(new Date(sessao!.expiraEm).getTime()).toBeGreaterThan(Date.now() + 11 * 3600_000)
  })

  test('C01 · o PIN não fica guardado em lugar nenhum do aparelho', async () => {
    rpc.colaboradorEntrar.mockResolvedValue(RESPOSTA())
    const { rotaAtual } = await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('4821')
    fireEvent.click(botaoEntrar())
    await waitFor(() => expect(rotaAtual()).toBe(caminhoColaborador.inicio))
    const tudo = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })
    expect(tudo).not.toContain('4821')
    expect(tudo).toContain(CHAVE_SESSAO)
  })

  test('C01 · o campo só aceita números e no máximo 6', async () => {
    await abrir()
    digitar('12a3-45678')
    expect(campoPin().value).toBe('123456')
    expect(campoPin()).toHaveAttribute('type', 'password')
    expect(campoPin()).toHaveAttribute('inputmode', 'numeric')
  })

  test('C01 · aparecem 4 quadradinhos e mais um a cada número depois do quarto', async () => {
    const { container } = await abrir()
    const casas = () => container.querySelectorAll('[data-pin-casa]').length
    expect(casas()).toBe(4)
    digitar('123')
    expect(casas()).toBe(4)
    digitar('1234')
    expect(casas()).toBe(5)
    digitar('12345')
    expect(casas()).toBe(6)
  })

  test('C01 · com menos de 4 números o botão Entrar não deixa enviar', async () => {
    await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('123')
    expect(botaoEntrar()).toBeDisabled()
    digitar('1234')
    expect(botaoEntrar()).toBeEnabled()
    expect(rpc.colaboradorEntrar).not.toHaveBeenCalled()
  })

  test('C01 · PIN incorreto: mostra o texto do banco, esvazia o campo e não entra', async () => {
    rpc.colaboradorEntrar.mockRejectedValue(new ErroRpc('pin_incorreto', 'PIN incorreto'))
    const { rotaAtual } = await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('0000')
    fireEvent.click(botaoEntrar())
    expect(await screen.findByRole('alert')).toHaveTextContent('PIN incorreto')
    expect(campoPin().value).toBe('')
    expect(rotaAtual()).toBe('/loja/colaborador')
    expect(lerSessao()).toBeNull()
  })

  test('C01 · bloqueio por tentativas: mostra o aviso de 15 minutos', async () => {
    rpc.colaboradorEntrar.mockRejectedValue(new ErroRpc('muitas_tentativas', 'Muitas tentativas. Aguarde 15 minutos'))
    await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('1234')
    fireEvent.click(botaoEntrar())
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Aguarde 15 minutos')
  })

  test('C01 · sem internet: avisa sem travar a tela', async () => {
    rpc.colaboradorEntrar.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('1234')
    fireEvent.click(botaoEntrar())
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(botaoEntrar()).toBeDisabled() // PIN esvaziado
  })

  test('C01 · usuário fora do formato do link não gasta tentativa (nem chama o banco)', async () => {
    await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'Carla Souza' } })
    digitar('1234')
    fireEvent.click(botaoEntrar())
    expect(await screen.findByRole('alert')).toHaveTextContent('Digite o seu usuário')
    expect(rpc.colaboradorEntrar).not.toHaveBeenCalled()
  })

  test('C01 · Enter no campo do PIN envia', async () => {
    rpc.colaboradorEntrar.mockResolvedValue(RESPOSTA())
    await abrir()
    fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'carla' } })
    digitar('1234')
    fireEvent.keyDown(campoPin(), { key: 'Enter' })
    await waitFor(() => expect(rpc.colaboradorEntrar).toHaveBeenCalledTimes(1))
  })

  test('C01 · quem já entrou aqui aparece como cartão, com o último escolhido e o PIN em foco', async () => {
    lembrarPerfil({ slug: 'joao', nome: 'João', sigla: 'pnz' })
    lembrarPerfil({ slug: 'carla', nome: 'Carla', sigla: 'pnz' })
    await abrir()
    const carla = screen.getByRole('button', { name: /^Carla\s*Loja/ })
    expect(carla).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^João\s*Loja/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByLabelText('Usuário')).not.toBeInTheDocument()
    expect(screen.getByLabelText('PIN de Carla (de 4 a 6 números)')).toHaveFocus()
    expect(screen.getByText('PIN de Carla')).toBeInTheDocument()
  })

  test('C01 · escolher o cartão do João entra como João, sem pedir o usuário', async () => {
    lembrarPerfil({ slug: 'joao', nome: 'João', sigla: 'pnz' })
    lembrarPerfil({ slug: 'carla', nome: 'Carla', sigla: 'pnz' })
    rpc.colaboradorEntrar.mockResolvedValue({ ...RESPOSTA(), nome: 'João', slug: 'joao' })
    const { rotaAtual } = await abrir()
    fireEvent.click(screen.getByRole('button', { name: /^João\s*Loja/ }))
    digitar('1234')
    fireEvent.click(botaoEntrar())
    await waitFor(() => expect(rotaAtual()).toBe(caminhoColaborador.inicio))
    expect(rpc.colaboradorEntrar).toHaveBeenCalledWith({ p_loja: 'PNZ', p_colaborador: 'joao', p_pin: '1234' })
    expect(lerPerfis()[0]).toMatchObject({ slug: 'joao' })
  })

  test('C01 · "Outro colaborador" mostra a loja e o usuário', async () => {
    lembrarPerfil({ slug: 'carla', nome: 'Carla', sigla: 'pnz' })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Outro/ }))
    expect(screen.getByLabelText('Usuário')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /PNZ/ })).toBeInTheDocument()
  })

  test('C01 · tirar o colaborador da lista apaga só o nome, nunca o PIN', async () => {
    lembrarPerfil({ slug: 'carla', nome: 'Carla', sigla: 'pnz' })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Tirar Carla da lista/ }))
    expect(lerPerfis()).toEqual([])
    expect(screen.getByLabelText('Usuário')).toBeInTheDocument()
    expect(localStorage.getItem(CHAVE_PERFIS)).toBe('[]')
  })

  test('C01 · com sessão válida vai direto para o início', async () => {
    gravarSessao(SESSAO)
    const r = renderTela(rota)
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.inicio))
  })

  test('C01 · volta para onde estava (só dentro da área do colaborador)', async () => {
    const r = renderTela(rota)
    await screen.findByRole('heading', { level: 1 })
    gravarSessao(SESSAO)
    await waitFor(() => expect(r.rotaAtual()).toBe(caminhoColaborador.inicio))
  })

  test('C01 · sessão vencida no aparelho é ignorada e apagada', async () => {
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ ...SESSAO, expiraEm: new Date(Date.now() - 1000).toISOString() }))
    const r = await abrir()
    expect(r.rotaAtual()).toBe('/loja/colaborador')
    expect(localStorage.getItem(CHAVE_SESSAO)).toBeNull()
  })

  test('C01 · sessão estragada no aparelho é ignorada', async () => {
    localStorage.setItem(CHAVE_SESSAO, '{quebrado')
    const r = await abrir()
    expect(r.rotaAtual()).toBe('/loja/colaborador')
  })

  test('C01 · sessão expirada no meio do uso: mostra o aviso uma vez', async () => {
    gravarSessao(SESSAO)
    encerrarLocal('expirada')
    expect(sessionStorage.getItem(CHAVE_AVISO)).not.toBeNull()
    await abrir()
    expect(screen.getByRole('status')).toHaveTextContent('Sessão expirada. Entre de novo com o seu PIN')
    expect(sessionStorage.getItem(CHAVE_AVISO)).toBeNull()
  })

  test('C01 · Esc limpa o PIN e, com o PIN vazio, volta para a loja', async () => {
    const r = await abrir({ url: ['/loja/pnz', '/loja/colaborador'], caminho: '/loja/colaborador', rotas: [{ path: '/loja', element: <p>escolha da loja</p> }] })
    digitar('12')
    fireEvent.keyDown(campoPin(), { key: 'Escape' })
    expect(campoPin().value).toBe('')
    fireEvent.keyDown(campoPin(), { key: 'Escape' })
    await waitFor(() => expect(r.rotaAtual()).toBe('/loja'))
  })

  test('C01 · "Voltar para a loja" leva para a escolha da loja', async () => {
    await abrir()
    expect(screen.getByRole('link', { name: 'Voltar para a loja' })).toHaveAttribute('href', '/loja')
  })
})
