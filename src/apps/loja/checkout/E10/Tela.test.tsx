import { fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { renderApp } from '@testes/unit/utilitarios/render'
import { CHAVES } from '@/apps/loja/_moldura/armazenamento'
import * as rpc from '@/lib/rpc'
import { LOJAS_EXEMPLO, rpcLojaExemplo } from '@/apps/loja/_moldura/exemplos-rpc'
import { gravarRascunho, lerRascunho, novoRascunho } from '../_comum/rascunho'
import { horariosRetirada, MENSAGENS_ENTREGA, useBairros, validarEntrega } from './entrega'
import rota from './rota'

vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  // dados completos da moldura (lojas, categorias, catálogo); o teste só troca o que precisa
  return { ...real, ...(await import('@/apps/loja/_moldura/exemplos-rpc')).rpcLojaExemplo, lojaCatalogo: vi.fn(), lojaLojas: vi.fn() }
})

const CARRINHO = [
  { produtoId: 'zomo', nome: 'Seda Zomo King Size Brown', preco: 5, quantidade: 2 },
  { produtoId: 'macarico', nome: 'Isqueiro maçarico Smoking', preco: 45, quantidade: 1 },
]
const BAIRROS = [
  { nome: 'Areia Branca', taxa: 7 },
  { nome: 'Centro', taxa: 5 },
]
type Lojas = Awaited<ReturnType<typeof rpc.lojaLojas>>

function preparar({ comDados = true, bairrosPnz = BAIRROS } = {}) {
  localStorage.setItem(CHAVES.idade, JSON.stringify({ confirmadaEm: '2026-11-30T12:00:00.000Z' }))
  localStorage.setItem(CHAVES.sigla, JSON.stringify('pnz'))
  localStorage.setItem(CHAVES.cookies, JSON.stringify('essenciais'))
  localStorage.setItem(CHAVES.carrinho('pnz'), JSON.stringify(CARRINHO))
  localStorage.setItem(CHAVES.carrinho('lem'), JSON.stringify(CARRINHO))
  // linhas completas da moldura; só os bairros da PNZ mudam por teste
  vi.mocked(rpc.lojaLojas).mockResolvedValue(LOJAS_EXEMPLO.map((l) => (l.codigo === 'PNZ' ? { ...l, bairros: bairrosPnz } : { ...l })) as Lojas)
  if (comDados)
    for (const s of ['pnz', 'lem'] as const)
      gravarRascunho({
        ...novoRascunho(s),
        cliente: { nome: 'Mariana Albuquerque', whatsapp: '(87) 98841-2207', nascimento: '27/11/1994', nascimentoISO: '1994-11-27' },
        etapas: { dados: true, entrega: false, pagamento: false },
      })
}

async function abrir(url = '/loja/pnz/checkout/entrega') {
  const r = renderApp(url)
  await screen.findByRole('heading', { level: 2, name: '2. Entrega ou retirada' }, { timeout: 4000 })
  return r
}
const receberEmCasa = () => fireEvent.click(screen.getByRole('radio', { name: /Receber em casa/ }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(rpc.lojaCatalogo).mockReset().mockImplementation(async (a) => (a.p_ids?.includes('zomo') ? [] : rpcLojaExemplo.lojaCatalogo(a)))
  vi.mocked(rpc.lojaLojas).mockReset().mockImplementation(rpcLojaExemplo.lojaLojas)
})

describe('E10 · regras da entrega', () => {
  const sexta = (h: number, m = 0) => new Date(2026, 11, 4, h, m) // sexta 04/12/2026
  const horario = { semana: [8, 23] as [number, number], domingo: [10, 22] as [number, number] }

  test('E10 · loja aberta: "O quanto antes" e as próximas horas cheias', () => {
    expect(horariosRetirada(horario, sexta(15, 20))).toEqual(['O quanto antes (até 20 min)', 'Hoje, 17h', 'Hoje, 18h', 'Hoje, 19h', 'Hoje, 20h'])
  })

  test('E10 · perto de fechar: sem "o quanto antes" e com horários de amanhã', () => {
    expect(horariosRetirada(horario, sexta(22, 40))).toEqual(['Amanhã, 08h', 'Amanhã, 10h', 'Amanhã, 14h'])
  })

  test('E10 · antes de abrir no domingo: a partir das 10h', () => {
    expect(horariosRetirada(horario, new Date(2026, 11, 6, 7, 0))[0]).toBe('Hoje, 10h')
  })

  test('E10 · entrega pede bairro da lista, rua e número', () => {
    expect(validarEntrega({ tipo: 'entrega', bairro: 'Outro', rua: ' ', numero: '', taxa: 0 }, BAIRROS)).toEqual({
      bairro: MENSAGENS_ENTREGA.bairro,
      rua: MENSAGENS_ENTREGA.rua,
      numero: MENSAGENS_ENTREGA.numero,
    })
    expect(validarEntrega({ tipo: 'entrega', bairro: 'Centro', rua: 'R. A', numero: '1', taxa: 5 }, BAIRROS)).toEqual({})
  })

  // Na tela, se loja_lojas falha a moldura mostra a E02 com erro; o "Tentar de novo" dos bairros fica testado no hook
  test('E10 · bairros sem resposta: estado de erro e "tentar de novo" carrega a lista', async () => {
    vi.mocked(rpc.lojaLojas).mockRejectedValueOnce(new Error('rede'))
    const { result } = renderHook(() => useBairros('PNZ'))
    await waitFor(() => expect(result.current.estado).toBe('erro'))
    expect(result.current.bairros).toEqual([])
    result.current.tentarDeNovo()
    await waitFor(() => expect(result.current.estado).toBe('pronto'))
    expect(result.current.bairros).toEqual([
      { nome: 'Centro', taxa: 5 },
      { nome: 'Areia Branca', taxa: 7 },
    ])
  })

  test('E10 · retirada só pede o horário', () => {
    expect(validarEntrega({ tipo: 'retirada', taxa: 0 }, BAIRROS)).toEqual({ horario: MENSAGENS_ENTREGA.horario })
  })
})

describe('E10 · Checkout · entrega', () => {
  test('E10 · rota /loja/<sigla>/checkout/entrega, pública', () => {
    expect(rota.caminho).toBe(':sigla/checkout/entrega')
    expect(rota.permissao).toBeUndefined()
  })

  test('E10 · sem os dados da E09 volta para a E09', async () => {
    preparar({ comDados: false })
    const { rotaAtual } = renderApp('/loja/pnz/checkout/entrega')
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout'), { timeout: 4000 })
  })

  test('E10 · mostra os dados da E09 com "Alterar" e a etapa 1 feita', async () => {
    preparar()
    await abrir()
    const dados = screen.getByRole('region', { name: '1. Seus dados' })
    expect(dados).toHaveTextContent('Mariana Albuquerque · (87) 98841-2207')
    expect(within(dados).getByRole('link', { name: 'Alterar seus dados' })).toHaveAttribute('href', '/loja/pnz/checkout')
    expect(within(screen.getByRole('list', { name: 'Etapas do pedido' })).getByText('Entrega').closest('li')).toHaveAttribute('aria-current', 'step')
  })

  test('E10 · retirada é o padrão, grátis, com endereço da loja e horário escolhido', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    expect(screen.getByRole('radio', { name: /Retirar na loja/ })).toBeChecked()
    expect(screen.getByText(/Grátis · R\. Joaquim Nabuco, 78/)).toBeInTheDocument()
    expect(screen.getAllByRole('radio', { name: /Hoje|Amanhã|O quanto antes/ })[0]).toBeChecked()
    expect(within(screen.getByRole('complementary')).getByText('Retirada na loja')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout/pagamento'))
    expect(lerRascunho('pnz')!.entrega).toMatchObject({ tipo: 'retirada', taxa: 0 })
    expect(lerRascunho('pnz')!.etapas.entrega).toBe(true)
  })

  test('E10 · receber em casa: bairros de loja_lojas com taxa e prazo da loja', async () => {
    preparar()
    await abrir()
    expect(screen.getByText('20 a 60 min · taxa por bairro')).toBeInTheDocument()
    receberEmCasa()
    const bairro = await screen.findByLabelText('Bairro')
    await waitFor(() => expect(within(bairro).getByRole('option', { name: /Areia Branca · R\$\s7,00/ })).toBeInTheDocument())
    expect(within(bairro).getByRole('option', { name: /Centro · R\$\s5,00/ })).toBeInTheDocument()
  })

  test('E10 · taxa do bairro entra no resumo (Areia Branca R$ 7,00)', async () => {
    preparar()
    await abrir()
    receberEmCasa()
    const bairro = await screen.findByLabelText('Bairro')
    await waitFor(() => expect(bairro).toBeEnabled())
    fireEvent.change(bairro, { target: { value: 'Areia Branca' } })
    const resumo = screen.getByRole('complementary')
    expect(within(resumo).getByText('Entrega · Areia Branca')).toBeInTheDocument()
    expect(within(resumo).getByText('R$ 7,00')).toBeInTheDocument()
    // (10 + 45) - 5% = 52,25 + 7,00
    expect(within(resumo).getByText('R$ 59,25')).toBeInTheDocument()
  })

  test('E10 · entrega sem bairro, rua e número mostra os erros e foca o bairro', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    receberEmCasa()
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Escolha o bairro.')).toBeInTheDocument()
    expect(screen.getByText('Digite a rua.')).toBeInTheDocument()
    expect(screen.getByText('Digite o número.')).toBeInTheDocument()
    expect(screen.getByLabelText('Bairro')).toHaveFocus()
    expect(rotaAtual()).toBe('/loja/pnz/checkout/entrega')
  })

  test('E10 · entrega completa grava o p_pedido.entrega e abre o pagamento', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    receberEmCasa()
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Bairro'), { target: { value: 'Areia Branca' } })
    fireEvent.change(screen.getByLabelText('Rua'), { target: { value: ' Rua Dr. Pacífico da Luz ' } })
    fireEvent.change(screen.getByLabelText('Número'), { target: { value: '214' } })
    fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'Casa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz/checkout/pagamento'))
    expect(lerRascunho('pnz')!.entrega).toEqual({
      tipo: 'entrega',
      bairro: 'Areia Branca',
      rua: 'Rua Dr. Pacífico da Luz',
      numero: '214',
      complemento: 'Casa',
      referencia: '',
      taxa: 7,
    })
  })

  test('E10 · voltar à entrega retoma o endereço digitado', async () => {
    preparar()
    const primeiro = await abrir()
    receberEmCasa()
    fireEvent.change(screen.getByLabelText('Rua'), { target: { value: 'Rua A' } })
    primeiro.unmount()
    await abrir()
    expect(screen.getByRole('radio', { name: /Receber em casa/ })).toBeChecked()
    expect(screen.getByLabelText('Rua')).toHaveValue('Rua A')
  })

  test('E10 · loja sem bairros cadastrados (LEM): entrega desligada, combina pelo WhatsApp', async () => {
    preparar()
    await abrir('/loja/lem/checkout/entrega')
    const casa = screen.getByRole('radio', { name: /Receber em casa/ })
    await waitFor(() => expect(casa).toBeDisabled())
    expect(screen.getByText('Combine a entrega pelo WhatsApp da loja')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Retirar na loja/ })).toBeChecked()
  })

  test('E10 · Esc volta para a loja', async () => {
    preparar()
    const { rotaAtual } = await abrir()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(rotaAtual()).toBe('/loja/pnz'))
  })
})
