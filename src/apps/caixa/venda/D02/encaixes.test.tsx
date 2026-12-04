// D02 · Caixa livre com as janelas que chegaram: F11 e ☰ (D11) e F1 (D13, com F2 → D14 dentro).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { ACOES_COM_CAIXA_ABERTO, useDesativadasPeloCaixa } from '../D04/janelas'
import CaixaLivre from './Tela'

// Troca, Devolução e Crédito do cliente têm janelas com testes próprios; aqui só o encaixe (D04/janelas-falsas.tsx)
vi.mock('@/apps/caixa/movimentos/D18', async () => (await import('../D04/janelas-falsas')).d18Falso)
vi.mock('@/apps/caixa/movimentos/D19', async () => (await import('../D04/janelas-falsas')).d19Falso)
vi.mock('@/apps/caixa/movimentos/D21', async () => (await import('../D04/janelas-falsas')).d21Falso)

const rpc = vi.hoisted(() => ({ abrirVenda: vi.fn(), definirClienteVenda: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const { historicoDe } = await import('@/apps/caixa/clientes/D15/dados-teste')
  return {
    ...real,
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
    historicoCliente: async (a: unknown) => historicoDe(a),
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

  it('VE-07 · F11 abre o menu (D11) com o que pede venda apagado; Devolução abre a janela da D19 e Esc volta ao Caixa livre', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F11' })
    await esperar()
    const menu = screen.getByRole('menu', { name: 'Menu principal' })
    for (const nome of [/Observação no cupom/, /Nova venda/, /Trocar de venda/, /Alterar valor do item/, /Cancelar cupom/]) {
      expect(within(menu).getByRole('menuitem', { name: nome })).toHaveAttribute('aria-disabled', 'true')
    }
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Devolução/ }))
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Devolução (teste)' })).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'CAIXA LIVRE' })).toBeInTheDocument()
  })

  it('VE-07 · Menu › Troca no Caixa livre abre a janela da D18 sem venda de destino (ela usa a venda vazia do terminal e leva à venda)', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F11' })
    await esperar()
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /^Troca\b/ }))
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Troca (teste)' })).toBeInTheDocument()
    expect(screen.getByTestId('troca-destino')).toHaveTextContent('sem venda')
  })

  it('VE-07 · Menu › Devolução registrada: o aviso aparece no Caixa livre', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F11' })
    await esperar()
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /^Devolução/ }))
    await esperar()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar a devolução' }))
    await esperar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Devolução registrada: R$ 15,00 · R$ 15,00 em Dinheiro')).toBeInTheDocument()
  })

  it('VE-07 · Menu › Crédito do cliente abre a janela da D21 sem cliente e, ao lançar, avisa', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F11' })
    await esperar()
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /^Crédito do cliente/ }))
    await esperar()
    expect(screen.getByTestId('credito-cliente')).toHaveTextContent('sem cliente')
    fireEvent.click(screen.getByRole('button', { name: 'Lançar o crédito' }))
    await esperar()
    expect(screen.getByText('Crédito de R$ 25,00 lançado para Cliente X')).toBeInTheDocument()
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

  it('VE-07 · F4 dentro do F1 abre o histórico completo (D15) do cliente da lista; Esc volta ao F1 e o F1 seguinte não reabre o histórico', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F1' })
    await esperar()
    const f1 = screen.getByRole('dialog', { name: 'Identificar cliente' })
    fireEvent.change(within(f1).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'mariana' } })
    await within(f1).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F4' })
    expect(await screen.findByRole('dialog', { name: /Histórico de Mariana/ })).toBeInTheDocument()
    // Esc fecha só o histórico: o F1 continua com a busca
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: /Histórico de/ })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Identificar cliente' })).toBeInTheDocument()
    // Esc no F1: Caixa livre, e o próximo F1 abre o F1 (não o histórico)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'F1' })
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Identificar cliente' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /Histórico de/ })).not.toBeInTheDocument()
  })

  it('F4 fora do F1 não faz nada no Caixa livre (F2, F4 e F5 não têm função na venda)', async () => {
    montar()
    await esperar()
    fireEvent.keyDown(document.body, { key: 'F4' })
    await esperar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('com o caixa fechado, Sangria, Suprimento, Troca, Devolução e Crédito ficam apagados no menu', async () => {
    montar('/caixa/fechamento', 'fechado')
    await esperar()
    expect(screen.getByTestId('desativadas')).toHaveTextContent(ACOES_COM_CAIXA_ABERTO.join(','))
    expect(ACOES_COM_CAIXA_ABERTO).toEqual(['suprimento', 'sangria', 'troca', 'devolucao', 'credito_cliente'])
  })
})
