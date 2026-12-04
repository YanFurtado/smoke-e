// D04 · F4 dentro do F1 abre o histórico completo do cliente (D15), na venda e dentro do pagamento (o F1 do D07 é o mesmo da D04).
// As janelas D13 e D15 são as de verdade, com o banco em memória nas RPCs de venda e as fichas e o histórico dos dados de teste delas.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from './Tela'
import { criarServidorFalso, type ServidorFalso } from './servidor-falso'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('./rpc-falso')
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const { historicoDe } = await import('@/apps/caixa/clientes/D15/dados-teste')
  return {
    ...real,
    ...rpcFalso(() => estado.srv),
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
    historicoCliente: async (a: unknown) => historicoDe(a),
  }
})
vi.mock('./banco', async (original) => ({ ...(await original<typeof import('./banco')>()), assinarLoja: () => () => {} }))

const T1 = TERMINAL_01.id
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }

function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/venda']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route index element={<p>CAIXA LIVRE</p>} />
          <Route path="venda" element={<VendaEmAndamento />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}
const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const tecla = async (key: string) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key })
  await esperar(6)
}
const f1 = () => screen.getByRole('dialog', { name: 'Identificar cliente' })
const historico = () => screen.queryByRole('dialog', { name: /Histórico de/ })

async function abrirF1ComMariana() {
  await tecla('F1')
  fireEvent.change(within(f1()).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'mariana' } })
  await within(f1()).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
}

describe('D04 · F4 no F1: histórico completo do cliente (D15)', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    const v = estado.srv.abrirVenda(T1)
    estado.srv.lancar(v, 'p-6264', 2)
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender', 'clientes.ver'] })
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-07 · na venda: F1, F4 abre o histórico da cliente da lista, Esc volta ao F1 e Esc fecha o F1 sem mudar a venda', async () => {
    montar()
    await esperar()
    await abrirF1ComMariana()
    await tecla('F4')
    expect(await screen.findByRole('dialog', { name: /Histórico de Mariana/ })).toBeInTheDocument()
    await tecla('Escape')
    expect(historico()).not.toBeInTheDocument()
    expect(f1()).toBeInTheDocument()
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Consumidor não identificado')).toBeInTheDocument() // abrir o histórico não pôs a cliente na venda
  })

  it('VE-07 · no pagamento: F3, F1, F4 abre o histórico; Esc, Esc e a janela de pagamento continua como estava', async () => {
    estado.srv.definirCliente(estado.srv.vendas[0].id, MARIANA)
    montar()
    await esperar()
    await tecla('F3')
    const pagamento = screen.getByRole('dialog', { name: 'Formas de pagamento' })
    await within(pagamento).findByRole('option', { name: 'Dinheiro' })
    await tecla('F1')
    await within(f1()).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
    await tecla('F4')
    expect(await screen.findByRole('dialog', { name: /Histórico de Mariana/ })).toBeInTheDocument()
    await tecla('Escape')
    expect(historico()).not.toBeInTheDocument()
    await tecla('Escape') // F1
    expect(screen.queryByRole('dialog', { name: 'Identificar cliente' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Formas de pagamento' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog', { name: 'Formas de pagamento' })).getByText('Mariana Albuquerque')).toBeInTheDocument()
  })

  it('F4 fora do F1 não faz nada na venda (F2, F4 e F5 não têm função)', async () => {
    montar()
    await esperar()
    await tecla('F4')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
