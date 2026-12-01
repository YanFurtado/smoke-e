// Portão do caixa (moldura): login, situação do caixa do terminal e o primeiro produto no Caixa livre.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from './moldura'
import type { SituacaoCaixa } from './portao'
import { _zerarSituacaoCaixa } from '@/apps/caixa/movimentos/D01/situacao'

const rpc = vi.hoisted(() => ({
  terminalInfo: vi.fn(),
  vendasAbertas: vi.fn(),
}))
vi.mock('@/lib/rpc', () => rpc)
const caixasFechados = vi.hoisted(() => ({ linhas: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/cliente', () => {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    not: () => consulta,
    order: () => consulta,
    limit: () => Promise.resolve({ data: caixasFechados.linhas, error: null }),
  }
  return { supabase: { from: () => consulta, rpc: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() } }
})

const TERMINAL_REAL = { ...TERMINAL_01, id: '0b6c3e2a-1d1f-4c7e-9d7a-2f6b8a9c0d11' }

function Endereco() {
  const l = useLocation()
  return (
    <p data-testid="endereco">
      {l.pathname}
      {l.search}
    </p>
  )
}

function montar(inicio: string, situacaoCaixa?: SituacaoCaixa) {
  return render(
    <MemoryRouter initialEntries={[inicio]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date())} situacaoCaixa={situacaoCaixa} />}>
          <Route index element={<input aria-label="Buscar produto" defaultValue="" />} />
          <Route path="venda" element={<p>venda em andamento</p>} />
          <Route path="fechamento" element={<p>fechamento</p>} />
        </Route>
        <Route path="/host/entrar" element={<p>tela de entrar</p>} />
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const esperar = () => act(async () => {})

describe('VE-01 · portão do caixa', () => {
  beforeEach(() => {
    rpc.terminalInfo.mockReset()
    rpc.vendasAbertas.mockReset().mockResolvedValue([])
    caixasFechados.linhas = []
    _zerarSituacaoCaixa()
  })
  afterEach(() => reiniciarSessaoTeste())

  it('sem login vai para /host/entrar?volta=<rota atual>', async () => {
    definirSessaoTeste({ situacao: 'anonimo' })
    montar('/caixa/venda?x=1')
    await esperar()
    expect(screen.getByText('tela de entrar')).toBeInTheDocument()
    expect(screen.getByTestId('endereco')).toHaveTextContent('/host/entrar?volta=%2Fcaixa%2Fvenda%3Fx%3D1')
  })

  it('caixa aberto: Caixa livre; terminal com venda aberta com itens vai para a D04', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    rpc.terminalInfo.mockResolvedValue({ caixa: { id: 'cx1' } })
    rpc.vendasAbertas.mockResolvedValue([{ id: 'v1', posicao: 1, qtd_itens: 2, total: 10 }])
    montar('/caixa')
    await esperar()
    await esperar()
    expect(rpc.terminalInfo).toHaveBeenCalledWith({ p_terminal_id: TERMINAL_REAL.id })
    expect(rpc.vendasAbertas).toHaveBeenCalledWith({ p_terminal_id: TERMINAL_REAL.id, p_tipo: 'dav' })
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa\/venda$/)
  })

  it('caixa aberto sem venda com itens: fica no Caixa livre', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    rpc.terminalInfo.mockResolvedValue({ caixa: { id: 'cx1' } })
    rpc.vendasAbertas.mockResolvedValue([{ id: 'v1', posicao: 1, qtd_itens: 0, total: 0 }])
    montar('/caixa')
    await esperar()
    await esperar()
    expect(screen.getByRole('textbox', { name: 'Buscar produto' })).toBeInTheDocument()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
  })

  it('terminal sem caixa nenhum: D01 Abrir caixa', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    rpc.terminalInfo.mockResolvedValue({ caixa: null })
    montar('/caixa')
    await esperar()
    await esperar()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa\/abrir$/)
  })

  it('último caixa fechado: D23 Caixa fechado, também na D04', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    rpc.terminalInfo.mockResolvedValue({ caixa: null })
    caixasFechados.linhas = [
      { id: 'cx0', aberto_em: '2026-11-30T11:00:00Z', fechado_em: '2026-11-30T21:00:00Z', fechado_automaticamente: false, usuario: { nome: 'Arthur' } },
    ]
    montar('/caixa/venda')
    await esperar()
    await esperar()
    await esperar()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa\/fechado$/)
  })

  it('as outras abas não passam pela situação do caixa', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    rpc.terminalInfo.mockResolvedValue({ caixa: null })
    montar('/caixa/fechamento')
    await esperar()
    await esperar()
    expect(screen.getByText('fechamento')).toBeInTheDocument()
  })

  it('situação fixa (vitrine) não vai ao banco', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_REAL, permissoes: ['caixa.vender'] })
    montar('/caixa', 'fechado')
    await esperar()
    expect(rpc.terminalInfo).not.toHaveBeenCalled()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa\/fechado$/)
  })

  it('aparelho sem terminal não vende', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: null, permissoes: ['caixa.vender'] })
    montar('/caixa')
    await esperar()
    expect(screen.getByText('Este aparelho não tem terminal')).toBeInTheDocument()
  })

  it('VE-03 · no Caixa livre, Enter com o código na busca abre a D04 com o texto para lançar', async () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    montar('/caixa')
    await esperar()
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    fireEvent.change(busca, { target: { value: '2*6264' } })
    fireEvent.keyDown(busca, { key: 'Enter' })
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa\/venda$/)
  })
})
