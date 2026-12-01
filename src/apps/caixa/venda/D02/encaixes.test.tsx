// D02 · Caixa livre com as janelas que chegaram: F11 e ☰ (D11) e F1 (D13, com F2 → D14 dentro).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { ACOES_COM_CAIXA_ABERTO, useDesativadasPeloCaixa } from '../D04/janelas'
import CaixaLivre from './Tela'

const rpc = vi.hoisted(() => ({ abrirVenda: vi.fn(), definirClienteVenda: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  return {
    ...real,
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
    abrirVenda: rpc.abrirVenda,
    definirClienteVenda: rpc.definirClienteVenda,
  }
})

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function Desativadas() {
  return <p data-testid="desativadas">{useDesativadasPeloCaixa().join(',')}</p>
}

function montar(inicio = '/caixa', situacaoCaixa?: 'aberto' | 'fechado') {
  return render(
    <MemoryRouter initialEntries={[inicio]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa={situacaoCaixa} />}>
          <Route index element={<CaixaLivre />} />
          <Route path="venda" element={<p>venda em andamento</p>} />
          <Route path="fechamento" element={<Desativadas />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const esperar = async (vezes = 3) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}

describe('D02 · Caixa livre: menu e cliente', () => {
  beforeEach(() => {
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    rpc.abrirVenda.mockReset().mockResolvedValue('venda-1')
    rpc.definirClienteVenda.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-07 · F11 abre o menu (D11) com o que pede venda apagado; ação sem tela avisa e Esc fecha o aviso', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F11' })
    await esperar()
    const menu = screen.getByRole('menu', { name: 'Menu principal' })
    for (const nome of [/Observação no cupom/, /Nova venda/, /Trocar de venda/, /Alterar valor do item/, /Cancelar cupom/]) {
      expect(within(menu).getByRole('menuitem', { name: nome })).toHaveAttribute('aria-disabled', 'true')
    }
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Suprimento/ }))
    await esperar()
    expect(screen.getByText('Suprimento ainda não disponível neste caixa')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByText(/ainda não disponível/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeInTheDocument()
  })

  it('VE-07 · o ☰ ao lado da busca abre o mesmo menu', async () => {
    montar()
    await esperar()
    fireEvent.click(screen.getByRole('button', { name: 'Menu principal' }))
    await esperar()
    expect(screen.getByRole('menu', { name: 'Menu principal' })).toBeInTheDocument()
  })

  it('VE-07 · F1 no Caixa livre: o cliente escolhido entra numa venda nova e a tela vai para a D04', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F1' })
    await esperar()
    const janela = screen.getByRole('dialog', { name: 'Identificar cliente' })
    fireEvent.change(within(janela).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'mariana' } })
    await within(janela).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' })
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/venda'))
    expect(rpc.abrirVenda).toHaveBeenCalledWith({ p_terminal_id: TERMINAL_01.id, p_tipo: 'dav' })
    expect(rpc.definirClienteVenda).toHaveBeenCalledWith({ p_venda_id: 'venda-1', p_cliente_id: 'c-mariana' })
  })

  it('com o caixa fechado, Sangria, Suprimento, Troca, Devolução e Crédito ficam apagados no menu', async () => {
    montar('/caixa/fechamento', 'fechado')
    await esperar()
    expect(screen.getByTestId('desativadas')).toHaveTextContent(ACOES_COM_CAIXA_ABERTO.join(','))
    expect(ACOES_COM_CAIXA_ABERTO).toEqual(['suprimento', 'sangria', 'troca', 'devolucao', 'credito_cliente'])
  })
})
