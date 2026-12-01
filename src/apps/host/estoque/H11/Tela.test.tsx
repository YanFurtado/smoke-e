import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { ErroRpc } from '@/lib/rpc'
import { HOJE_EXEMPLO, MOVIMENTOS_EXEMPLO, PRODUTO_RASTREIO_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({ ...(await orig<typeof import('./dados')>()), dataDeHoje: vi.fn(), carregarProduto: vi.fn(), rastrear: vi.fn() }))
vi.mock('@/app/roteador', () => ({
  listarTelas: () => [
    { codigo: 'H06', app: 'host', caminho: 'estoque' },
    { codigo: 'H08', app: 'host', caminho: 'estoque/produtos/:id' },
    { codigo: 'H24', app: 'host', caminho: 'relatorios/visualizar' },
  ],
}))

const m = vi.mocked(dados)

function abrir(busca = '?produto=prod-7702') {
  return renderComRoteador(<Tela />, {
    url: `/host/estoque/rastrear${busca}`,
    caminho: '/host/estoque/rastrear',
    rotas: [
      { path: '/host/estoque/produtos/:id', element: <p>Cadastro do produto aberto</p> },
      { path: '/host/estoque', element: <p>Lista do estoque</p> },
      { path: '/host/relatorios/visualizar', element: <p>Relatório</p> },
    ],
  })
}
const linhas = () => within(screen.getByRole('list', { name: 'Movimentos do produto' })).getAllByRole('listitem')

beforeEach(() => {
  definirSessaoTeste({ perfil: 'gerente', permissoes: ['host.acessar', 'estoque.ver', 'estoque.rastrear'] })
  m.dataDeHoje.mockResolvedValue(HOJE_EXEMPLO)
  m.carregarProduto.mockResolvedValue(structuredClone(PRODUTO_RASTREIO_EXEMPLO))
  m.rastrear.mockResolvedValue(structuredClone(MOVIMENTOS_EXEMPLO))
})
afterEach(() => vi.clearAllMocks())

describe('H11 · Rastrear produto', () => {
  test('ES-05 · abre com o produto, os saldos e a vida inteira do produto (do cadastro até hoje)', async () => {
    abrir()
    expect(await screen.findByTestId('h11-produto')).toHaveTextContent('Piteira de vidro Squadafum 6 mm')
    expect(screen.getByTestId('h11-saldo-frente')).toHaveTextContent('15')
    expect(screen.getByTestId('h11-saldo-fundo')).toHaveTextContent('44')
    await waitFor(() => expect(m.rastrear).toHaveBeenCalledWith('loja-pnz', 'prod-7702', '2026-11-03', HOJE_EXEMPLO))
    expect(m.carregarProduto).toHaveBeenCalledWith('loja-pnz', 'prod-7702')
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    expect(linhas()).toHaveLength(16)
    expect(screen.getByTestId('h11-saldo-frente').closest('div')).toHaveTextContent('mín. 6')
  })

  test('ES-05 · mostra do mais novo ao mais velho, com quantidade, saldo depois e documento', async () => {
    abrir()
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    const l = linhas()
    expect(l[0]).toHaveTextContent('24/11 10:12')
    expect(l[0]).toHaveTextContent('Venda')
    expect(l[0]).toHaveTextContent('Frente de loja')
    expect(l[0]).toHaveTextContent('−1')
    expect(l[0]).toHaveTextContent('Frente 15')
    expect(l[0]).toHaveTextContent('DAV 004871')
    expect(l[2]).toHaveTextContent('Entrada manual · bonificação')
    expect(l[2]).toHaveTextContent('+2')
    expect(l[2]).toHaveTextContent('Fundo 44')
    expect(l[15]).toHaveTextContent('Estoque inicial')
    expect(l[15]).toHaveTextContent('+40')
    expect(l[15]).toHaveTextContent('Fundo 40')
  })

  test('ES-05 · transferência é uma linha só, com os dois saldos; a desfeita vai no sentido contrário', async () => {
    abrir()
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    const l = linhas()
    expect(l[3]).toHaveTextContent('Transferência desfeita')
    expect(l[3]).toHaveTextContent('Quantidade errada')
    expect(l[3]).toHaveTextContent('Frente → Fundo')
    expect(l[3]).toHaveTextContent('Frente 18 · Fundo 42')
    expect(l[3]).toHaveTextContent('TR-000181')
    expect(l[4]).toHaveTextContent('Fundo → Frente')
    expect(l[4]).toHaveTextContent('Frente 26 · Fundo 34')
  })

  test('ES-05 · filtro por local mostra só o que mexeu naquele estoque, com o saldo dele', async () => {
    abrir()
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    expect(screen.getByRole('radio', { name: /Frente e Fundo/ })).toHaveTextContent('16')
    expect(screen.getByRole('radio', { name: /Frente de loja/ })).toHaveTextContent('13')
    expect(screen.getByRole('radio', { name: /Fundo de loja/ })).toHaveTextContent('7')
    fireEvent.click(screen.getByRole('radio', { name: /Fundo de loja/ }))
    await waitFor(() => expect(linhas()).toHaveLength(7))
    const t = linhas().find((x) => x.textContent?.includes('TR-000178'))!
    expect(t).toHaveTextContent('Fundo 42')
    expect(t).not.toHaveTextContent('Frente 19')
    expect(t).toHaveTextContent('−10') // saiu do Fundo
  })

  test('ES-05 · a soma dos movimentos bate com os saldos da Frente e do Fundo', async () => {
    abrir()
    const c = await screen.findByTestId('h11-conferencia')
    expect(c).toHaveTextContent('A soma dos movimentos bate com o saldo atual')
    expect(c).toHaveTextContent('Frente 0 → 15 (+15)')
    expect(c).toHaveTextContent('Fundo 0 → 44 (+44)')
  })

  test('ES-05 · se o saldo atual não fecha com os movimentos, avisa', async () => {
    m.carregarProduto.mockResolvedValue({ ...structuredClone(PRODUTO_RASTREIO_EXEMPLO), fundo: 45 })
    abrir()
    const c = await screen.findByTestId('h11-conferencia')
    expect(c).toHaveTextContent('Não bate: O último movimento deixa 44, mas o saldo atual é 45')
  })

  test('ES-05 · período não aceita data futura e relê pelo banco ao mudar', async () => {
    const { rotaAtual } = abrir('?produto=prod-7702&de=2026-11-10&ate=2026-12-30')
    await waitFor(() => expect(m.rastrear).toHaveBeenCalledWith('loja-pnz', 'prod-7702', '2026-11-10', HOJE_EXEMPLO))
    expect(m.rastrear.mock.calls.some((c) => c[3] > HOJE_EXEMPLO)).toBe(false)
    fireEvent.click(await screen.findByTestId('h11-de'))
    const cal = screen.getByRole('dialog', { name: 'Escolher período' })
    expect(within(cal).getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
    expect(within(cal).getByRole('button', { name: /^25 de novembro/ })).toBeDisabled() // depois de hoje (24/11)
    fireEvent.click(within(cal).getByRole('button', { name: /^12 de novembro/ }))
    fireEvent.click(within(cal).getByRole('button', { name: /^20 de novembro/ }))
    await waitFor(() => expect(rotaAtual()).toContain('de=2026-11-12&ate=2026-11-20'))
    await waitFor(() => expect(m.rastrear).toHaveBeenLastCalledWith('loja-pnz', 'prod-7702', '2026-11-12', '2026-11-20'))
  })

  test('ES-05 · sem movimento e sem saldo: avisa e não mostra conferência', async () => {
    m.rastrear.mockResolvedValue([])
    m.carregarProduto.mockResolvedValue({ ...structuredClone(PRODUTO_RASTREIO_EXEMPLO), frente: 0, fundo: 0 })
    abrir()
    expect(await screen.findByText('Nenhum movimento neste período')).toBeInTheDocument()
    expect(screen.queryByTestId('h11-conferencia')).toBeNull()
  })

  test('ES-05 · erro do banco aparece na tela', async () => {
    m.rastrear.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    abrir()
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  test('ES-05 · mais de 100 movimentos: mostra 100 e libera o resto num botão', async () => {
    const muitos = Array.from({ length: 130 }, (_, i) => ({
      ...MOVIMENTOS_EXEMPLO[0],
      id: `x-${i}`,
      saldo_antes: 1000 + i,
      saldo_depois: 1000 + i - 1,
      criado_em: `2026-11-24T${String(10 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00-03:00`,
    }))
    m.rastrear.mockResolvedValue(muitos)
    abrir()
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    expect(linhas()).toHaveLength(100)
    fireEvent.click(screen.getByRole('button', { name: /Mostrar mais \(30\)/ }))
    expect(linhas()).toHaveLength(130)
  })

  test('ES-05 · Relatório e Cadastro do produto usam o produto e as datas da página; Esc volta ao cadastro', async () => {
    const { rotaAtual } = abrir('?produto=prod-7702&local=fundo&de=2026-11-01&ate=2026-11-24')
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    fireEvent.click(screen.getByRole('button', { name: 'Relatório' }))
    await screen.findByText('Relatório')
    expect(rotaAtual()).toBe('/host/relatorios/visualizar?r=entrada-saida-estoque&prod=prod-7702&de=2026-11-01&ate=2026-11-24')
  })

  test('ES-05 · Esc volta para o cadastro do produto, no estoque que estava aberto', async () => {
    const { rotaAtual } = abrir('?produto=prod-7702&local=fundo')
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    await screen.findByText('Cadastro do produto aberto')
    expect(rotaAtual()).toBe('/host/estoque/produtos/prod-7702?local=fundo')
  })

  test('ES-05 · sem produto na URL explica como chegar aqui', async () => {
    abrir('')
    expect(await screen.findByText(/Abra um produto no estoque/)).toBeInTheDocument()
    expect(m.rastrear).not.toHaveBeenCalled()
  })

  test('ES-05 · a cada carga lê de novo o produto junto com os movimentos (saldo e linha do tempo do mesmo momento)', async () => {
    m.carregarProduto.mockResolvedValueOnce(structuredClone(PRODUTO_RASTREIO_EXEMPLO)).mockResolvedValue({ ...structuredClone(PRODUTO_RASTREIO_EXEMPLO), frente: 14 })
    abrir()
    await screen.findByTestId('h11-produto')
    // a 1ª leitura do produto serve ao período padrão; a carga dos movimentos lê o produto outra vez
    await waitFor(() => expect(m.carregarProduto).toHaveBeenCalledTimes(2))
    expect(await screen.findByTestId('h11-conferencia')).toHaveTextContent('Não bate: O último movimento deixa 15, mas o saldo atual é 14')
    expect(screen.getByTestId('h11-saldo-frente')).toHaveTextContent('14')
    fireEvent.click(await screen.findByTestId('h11-de'))
    const cal = screen.getByRole('dialog', { name: 'Escolher período' })
    fireEvent.click(within(cal).getByRole('button', { name: /^12 de novembro/ }))
    fireEvent.click(within(cal).getByRole('button', { name: /^20 de novembro/ }))
    await waitFor(() => expect(m.carregarProduto).toHaveBeenCalledTimes(4)) // um toque para cada ponta do período
    await waitFor(() => expect(m.rastrear).toHaveBeenLastCalledWith('loja-pnz', 'prod-7702', '2026-11-12', '2026-11-20'))
  })

  test('ES-05 · produto sem movimento do cadastro até hoje mas com saldo: não bate', async () => {
    m.rastrear.mockResolvedValue([])
    m.carregarProduto.mockResolvedValue({ ...structuredClone(PRODUTO_RASTREIO_EXEMPLO), frente: 3, fundo: 0 })
    abrir()
    expect(await screen.findByText('Nenhum movimento neste período')).toBeInTheDocument()
    expect(screen.getByTestId('h11-conferencia')).toHaveTextContent('Não bate: Não há nenhum movimento na Frente de loja, mas o saldo atual é 3')
  })

  test('ES-05 · resposta cortada pelo servidor (1.000 movimentos): histórico incompleto, sem dizer que bate', async () => {
    const muitos = Array.from({ length: 1000 }, (_, i) => ({
      ...MOVIMENTOS_EXEMPLO[0],
      id: `x-${i}`,
      saldo_antes: 2000 - i,
      saldo_depois: 1999 - i,
      criado_em: `2026-11-24T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00-03:00`,
    }))
    m.rastrear.mockResolvedValue(muitos)
    abrir()
    const c = await screen.findByTestId('h11-conferencia')
    expect(c).toHaveTextContent('Histórico incompleto')
    expect(c).toHaveTextContent('1.000 movimentos')
    expect(c).not.toHaveTextContent('bate')
  })

  test('ES-05 · sem a data do servidor não consulta nem usa a do computador; Tentar de novo resolve', async () => {
    m.dataDeHoje.mockRejectedValueOnce(new Error('rede'))
    abrir()
    expect(await screen.findByText('Não foi possível obter a data do servidor')).toBeInTheDocument()
    expect(m.rastrear).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByRole('list', { name: 'Movimentos do produto' })
    expect(screen.queryByText('Não foi possível obter a data do servidor')).toBeNull()
    expect(m.rastrear).toHaveBeenCalledWith('loja-pnz', 'prod-7702', '2026-11-03', HOJE_EXEMPLO)
  })
})
