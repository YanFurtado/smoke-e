import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as rpc from '@/lib/rpc'
import { HOJE_EXEMPLO, RESUMO_EXEMPLO, TRANSFERENCIAS_EXEMPLO } from './exemplo'
import * as dados from './dados'
import Tela from './Tela'

vi.mock('./dados', async (orig) => ({ ...(await orig<typeof import('./dados')>()), dataDeHoje: vi.fn(), resumo: vi.fn(), listar: vi.fn(), desfazer: vi.fn(), contagensDasAbas: vi.fn() }))
vi.mock('@/lib/rpc', async (orig) => ({ ...(await orig<typeof import('@/lib/rpc')>()), autorizadores: vi.fn(), autorizar: vi.fn() }))
vi.mock('@/app/roteador', () => ({
  listarTelas: () => [
    { codigo: 'H06', app: 'host', caminho: 'estoque' },
    { codigo: 'H12', app: 'host', caminho: 'estoque/importar' },
    { codigo: 'H24', app: 'host', caminho: 'relatorios/visualizar' },
  ],
}))

const m = vi.mocked(dados)
const r = vi.mocked(rpc)

function abrir(busca = '') {
  return renderComRoteador(<Tela />, {
    url: `/host/estoque/transferencias${busca}`,
    caminho: '/host/estoque/transferencias',
    rotas: [
      { path: '/host/estoque', element: <p>Lista do estoque</p> },
      { path: '/host/relatorios/visualizar', element: <p>Relatório</p> },
    ],
  })
}
const abrirTransf = async (n: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`TR-${n}`) }))

beforeEach(() => {
  definirSessaoTeste({ perfil: 'administrador', permissoes: ['host.acessar', 'estoque.ver', 'estoque.desfazer_transferencia'] })
  m.dataDeHoje.mockResolvedValue(HOJE_EXEMPLO)
  m.resumo.mockResolvedValue(structuredClone(RESUMO_EXEMPLO))
  m.listar.mockResolvedValue({ transferencias: structuredClone(TRANSFERENCIAS_EXEMPLO), total: TRANSFERENCIAS_EXEMPLO.length, cortada: false })
  m.desfazer.mockResolvedValue(1)
  m.contagensDasAbas.mockResolvedValue({ frente: { todos: 412, repor: 3, inativos: 1 }, fundo: { todos: 398, repor: 2, inativos: 0 } })
  r.autorizadores.mockResolvedValue([{ id: 'u-adm', nome: 'Lucas', perfil: 'Administrador' }])
  r.autorizar.mockResolvedValue('token-adm')
})
afterEach(() => vi.clearAllMocks())

describe('H10 · Transferências', () => {
  test('ES-04 · abre no dia de hoje do servidor, com os quadros', async () => {
    abrir()
    expect(await screen.findByTestId('h10-de')).toHaveTextContent('30/11/2026')
    expect(screen.getByTestId('h10-ate')).toHaveTextContent('30/11/2026')
    await waitFor(() => expect(m.listar).toHaveBeenCalledWith('loja-pnz', HOJE_EXEMPLO, HOJE_EXEMPLO))
    const quadros = screen.getByTestId('h10-quadros')
    expect(within(quadros).getByText('Transferências').parentElement).toHaveTextContent('2')
    expect(within(quadros).getByText('Unidades movidas').parentElement).toHaveTextContent('26')
    expect(within(quadros).getByText('Unidades movidas').parentElement).toHaveTextContent('desfeitas à parte: 6')
    expect(within(quadros).getByText('Valor a custo').parentElement).toHaveTextContent('R$ 294,40')
    expect(within(quadros).getByText('Itens desfeitos').parentElement).toHaveTextContent('1')
  })

  test('ES-04 · período não aceita data futura (fim vai para hoje)', async () => {
    const { rotaAtual } = abrir('?de=2026-11-20&ate=2026-12-05')
    await screen.findByRole('button', { name: /TR-000184/ })
    expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', '2026-11-20', '2026-11-30')
    expect(m.listar.mock.calls.some((c) => c[2] > HOJE_EXEMPLO)).toBe(false)
    fireEvent.click(screen.getByTestId('h10-de'))
    const cal = screen.getByRole('dialog', { name: 'Escolher período' })
    expect(within(cal).getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
    expect(within(cal).getByRole('button', { name: /^30 de novembro, com transferência/ })).toBeEnabled()
    expect(within(cal).getByRole('button', { name: /^27 de novembro, com transferência/ })).toBeInTheDocument()
    fireEvent.click(within(cal).getByRole('button', { name: /^24 de novembro/ }))
    fireEvent.click(within(cal).getByRole('button', { name: /^27 de novembro/ }))
    await waitFor(() => expect(rotaAtual()).toContain('de=2026-11-24&ate=2026-11-27'))
    await waitFor(() => expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', '2026-11-24', '2026-11-27'))
  })

  test('ES-04 · busca por produto e filtro por rota', async () => {
    abrir()
    await screen.findByRole('button', { name: /TR-000184/ })
    fireEvent.click(screen.getByRole('radio', { name: /Frente → Fundo/ }))
    expect(screen.queryByRole('button', { name: /TR-000184/ })).toBeNull()
    expect(screen.getByRole('button', { name: /TR-000183/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Todas as rotas/ }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar transferência' }), { target: { value: 'ocb' } })
    expect(screen.getByRole('button', { name: /TR-000184/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /TR-000183/ })).toBeNull()
  })

  test('ES-04 · unidades e valor da transferência contam só o que não foi desfeito', async () => {
    abrir()
    const cab = await screen.findByRole('button', { name: /TR-000184/ })
    expect(cab).toHaveTextContent('24')
    expect(cab).toHaveTextContent('R$ 98,40')
    expect(cab).toHaveTextContent('Desfeita em parte')
  })

  test('ES-04 · desfazer selecionados pede motivo e a senha do administrador', async () => {
    m.desfazer.mockRejectedValueOnce(new rpc.ErroRpc('senha_administrador', 'Senha do administrador', 'estoque.desfazer_transferencia'))
    abrir()
    await abrirTransf('000184')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Escolher OCB King Size Slim Ultimate' }))
    fireEvent.click(screen.getByRole('button', { name: /Desfazer selecionados \(1\)/ }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer transferência TR-000184' })
    expect(within(janela).getByTestId('h10-desfazer-itens')).toHaveTextContent('OCB King Size Slim Ultimate12 un.')
    fireEvent.click(within(janela).getByRole('button', { name: 'Desfazer' }))
    expect(await within(janela).findByText('Escolha o motivo', { selector: 'p' })).toBeInTheDocument()
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Quantidade errada' } })
    fireEvent.change(within(janela).getByLabelText('Observação'), { target: { value: 'Contagem refeita na frente' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Desfazer' }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '9999' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText(/TR-000184: 1 item desfeito\. Os produtos voltaram para o Fundo de loja/)).toBeInTheDocument()
    expect(m.desfazer).toHaveBeenLastCalledWith('t-184', ['i-2'], 'Quantidade errada · Contagem refeita na frente', 'token-adm')
    expect(r.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'estoque.desfazer_transferencia', p_senha: '9999' }))
  })

  test('ES-04 · desfazer o restante manda todos os itens ainda não desfeitos (null)', async () => {
    abrir()
    await abrirTransf('000184')
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer o restante' }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer transferência TR-000184' })
    expect(within(janela).getByTestId('h10-desfazer-itens')).toHaveTextContent('Seda Zomo King Size Rosa12 un.OCB King Size Slim Ultimate12 un.')
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Contagem refeita' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(m.desfazer).toHaveBeenCalledWith('t-184', null, 'Contagem refeita', null))
  })

  test('ES-04 · não desfaz se o produto já saiu do destino (recusa do banco)', async () => {
    m.desfazer.mockRejectedValueOnce(new rpc.ErroRpc('ja_saiu_do_destino', 'Não dá para desfazer: Seda Zomo King Size Rosa já saiu de Frente de loja'))
    abrir()
    await abrirTransf('000184')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Escolher Seda Zomo King Size Rosa' }))
    fireEvent.click(screen.getByRole('button', { name: /Desfazer selecionados/ }))
    const janela = await screen.findByRole('dialog', { name: 'Desfazer transferência TR-000184' })
    fireEvent.change(within(janela).getByLabelText('Motivo'), { target: { value: 'Produto errado' } })
    fireEvent.click(within(janela).getByRole('button', { name: 'Desfazer' }))
    expect(await within(janela).findByText('Não dá para desfazer: Seda Zomo King Size Rosa já saiu de Frente de loja')).toBeInTheDocument()
  })

  test('ES-04 · item já desfeito aparece à parte, sem caixa de escolher', async () => {
    abrir()
    await abrirTransf('000184')
    expect(screen.queryByRole('checkbox', { name: 'Escolher Essência Zomo Strong Mint 50 g' })).toBeNull()
    expect(screen.getByText(/desfeito em 30\/11 10:05 por Lucas/)).toBeInTheDocument()
    expect(screen.getByText(/Desfeito · Lançado a mais/)).toBeInTheDocument()
  })

  test('ES-04 · romaneio conta só o transferido e mostra o desfeito à parte', async () => {
    abrir()
    await abrirTransf('000184')
    fireEvent.click(screen.getByRole('button', { name: 'Romaneio' }))
    const janela = await screen.findByRole('dialog', { name: 'Romaneio' })
    const folha = within(janela).getByTestId('h10-romaneio')
    expect(folha).toHaveTextContent('Romaneio de transferência TR-000184')
    expect(folha).toHaveTextContent('Total transferido: 2 produtos · 24 un. · R$ 98,40 a custo')
    expect(folha).toHaveTextContent('Desfeito (não conta no total): 6 un.')
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {})
    fireEvent.click(within(janela).getByRole('button', { name: /Imprimir/ }))
    expect(imprimir).toHaveBeenCalled()
  })

  test('ES-04 · Relatório de transferências usa as datas da página', async () => {
    const { rotaAtual } = abrir('?de=2026-11-01&ate=2026-11-30')
    await screen.findByRole('button', { name: /TR-000184/ })
    fireEvent.click(screen.getByRole('button', { name: /Relatório de transferências/ }))
    await screen.findByText('Relatório')
    expect(rotaAtual()).toBe('/host/relatorios/visualizar?r=transferencias&de=2026-11-01&ate=2026-11-30')
  })

  test('ES-04 · Esc volta para o estoque', async () => {
    abrir()
    await screen.findByRole('button', { name: /TR-000184/ })
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(await screen.findByText('Lista do estoque')).toBeInTheDocument()
  })

  test('ES-04 · sem a data do servidor não consulta nada nem usa a do computador; Tentar de novo resolve', async () => {
    m.dataDeHoje.mockRejectedValueOnce(new Error('rede'))
    abrir('?de=2026-11-20&ate=2026-11-30')
    expect(await screen.findByText('Não foi possível obter a data do servidor')).toBeInTheDocument()
    expect(m.listar).not.toHaveBeenCalled()
    expect(m.resumo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByRole('button', { name: /TR-000184/ })
    expect(screen.queryByText('Não foi possível obter a data do servidor')).toBeNull()
    expect(m.listar).toHaveBeenLastCalledWith('loja-pnz', '2026-11-20', '2026-11-30')
  })

  test('ES-04 · lista cortada pelo servidor (mais de 1.000) avisa que está incompleta', async () => {
    m.listar.mockResolvedValue({ transferencias: structuredClone(TRANSFERENCIAS_EXEMPLO), total: 1432, cortada: true })
    abrir()
    const aviso = await screen.findByText('Lista incompleta')
    expect(aviso.parentElement).toHaveTextContent('O período tem 1.432 transferências e a lista mostra só 2')
    expect(aviso.parentElement).toHaveTextContent('Os quadros contam todas')
  })

  test('ES-04 · lista completa não mostra aviso de lista incompleta', async () => {
    abrir()
    await screen.findByRole('button', { name: /TR-000184/ })
    expect(screen.queryByText('Lista incompleta')).toBeNull()
  })
})
