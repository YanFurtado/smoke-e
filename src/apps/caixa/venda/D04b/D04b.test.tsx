// D04b · Alerta de estoque baixo (P14) na venda de verdade (D04 + moldura), com o servidor em memória que devolve
// alerta_estoque como lancar_item: produto que chega ao mínimo da frente mostra a faixa acima do total, sem
// interromper, e ela some na próxima leitura.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '../D04/Tela'
import { criarServidorFalso, PRODUTOS_TESTE, type ServidorFalso } from '../D04/servidor-falso'
import { FaixaEstoqueBaixo } from './index'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('../D04/rpc-falso')
  return { ...real, ...rpcFalso(() => estado.srv) }
})
vi.mock('../D04/banco', async (original) => ({ ...(await original<typeof import('../D04/banco')>()), assinarLoja: () => () => {} }))

const T1 = TERMINAL_01.id
// Seda Rosa: 3 na frente, mínimo 6 → ao vender 1 sobram 2 (o exemplo do FigCraft)
const ROSA = { id: 'p-6265', codigo: 6265, descricao: 'Seda Zomo King Size Rosa', codigo_barras: '7898950236265', preco: 5, frente: 3, fundo: 8, minimo: 6 }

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
/** Lê um código de barras como o leitor (teclas rápidas + Enter na página). */
async function ler(codigo: string) {
  for (const ch of codigo) fireEvent.keyDown(document.body, { key: ch })
  fireEvent.keyDown(document.body, { key: 'Enter' })
  await esperar(8)
}
const faixa = () => screen.queryByText('Estoque baixo')?.closest('[role="status"]') ?? null
const linhasDoCupom = () => within(screen.getByRole('region', { name: 'Cupom' })).getAllByRole('listitem')

describe('D04b · Alerta de estoque baixo (P14)', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso([...PRODUTOS_TESTE, ROSA])
    estado.srv.lancar(estado.srv.abrirVenda(T1), 'p-6264', 1)
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-02 · produto vendido que chega ao mínimo mostra a faixa "<produto> ficou com N na frente · mínimo M" sem interromper a venda', async () => {
    montar()
    await esperar()
    expect(faixa()).toBeNull()
    await ler('7898950236265')
    await waitFor(() => expect(faixa()).not.toBeNull())
    expect(faixa()).toHaveTextContent('Estoque baixo')
    expect(faixa()).toHaveTextContent('Seda Zomo King Size Rosa ficou com 2 na frente · mínimo 6')
    // a venda continua: o item entrou, nenhuma janela abriu e o foco segue na barra
    expect(linhasDoCupom()).toHaveLength(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Buscar produto' })[0]).toHaveFocus()
  })

  it('VE-02 · a faixa fica acima do total e some na próxima leitura (produto sem alerta)', async () => {
    montar()
    await esperar()
    await ler('7898950236265')
    await waitFor(() => expect(faixa()).not.toBeNull())
    const total = screen.getByText('Qtde itens').closest('div')!.parentElement!
    expect(faixa()!.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await ler('7898950239001') // Narguilé: mínimo 0, sem alerta
    await esperar(6)
    expect(faixa()).toBeNull()
    expect(linhasDoCupom()).toHaveLength(3)
  })

  it('VE-02 · chegar exatamente ao mínimo também avisa; mínimo 0 nunca avisa', async () => {
    estado.srv.produtos.find((p) => p.id === 'p-7702')!.frente = 2 // mínimo 1: vender 1 deixa 1
    montar()
    await esperar()
    await ler('7898950237702')
    await waitFor(() => expect(faixa()).toHaveTextContent('Piteira de vidro Squadafum 6 mm ficou com 1 na frente · mínimo 1'))
    await ler('7898950239001') // chega a 0, mas o mínimo cadastrado é 0
    await esperar(6)
    expect(faixa()).toBeNull()
  })

  it('VE-02 · leitura recusada também apaga a faixa anterior', async () => {
    montar()
    await esperar()
    await ler('7898950236265')
    await waitFor(() => expect(faixa()).not.toBeNull())
    estado.srv.produtos.find((p) => p.id === 'p-9001')!.frente = 0
    await ler('7898950239001') // sem estoque: abre o aviso D05
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Produto sem estoque' })).toBeInTheDocument())
    expect(faixa()).toBeNull()
  })

  it('VE-02 · trocar de venda (F8) apaga a faixa, que era da venda lida', async () => {
    estado.srv.lancar(estado.srv.abrirVenda(T1), 'p-2210', 1) // 2ª venda aberta
    montar()
    await esperar()
    await ler('7898950236265')
    await waitFor(() => expect(faixa()).not.toBeNull())
    fireEvent.keyDown(document.body, { key: 'F8' })
    await esperar(6)
    expect(faixa()).toBeNull()
  })

  it('o componente não mostra nada sem texto', () => {
    const { container, rerender } = render(<FaixaEstoqueBaixo alerta={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<FaixaEstoqueBaixo alerta="Seda X ficou com 2 na frente · mínimo 6" />)
    expect(screen.getByRole('status')).toHaveTextContent('Seda X ficou com 2 na frente · mínimo 6')
  })
})
