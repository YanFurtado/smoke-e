// D04 · menu principal (D11): Troca (D18), Devolução (D19) e Crédito do cliente (D21) abrem as janelas do pdv-caixa, e o F6
// sem item com Crédito de troca abre o Sim/Não de desfazer a troca (D18). As janelas de verdade têm testes nas pastas delas
// (D04/janelas-falsas.tsx faz o papel delas): aqui se prova o encaixe, ou seja, qual venda recebe a troca, que cliente vem
// preenchido, o que a venda faz depois e que o F6 vira "Desfazer troca" só quando é o caso.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from './Tela'
import { criarServidorFalso, type ServidorFalso } from './servidor-falso'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso }))
vi.mock('@/apps/caixa/movimentos/D18', async () => (await import('./janelas-falsas')).d18Falso)
vi.mock('@/apps/caixa/movimentos/D19', async () => (await import('./janelas-falsas')).d19Falso)
vi.mock('@/apps/caixa/movimentos/D21', async () => (await import('./janelas-falsas')).d21Falso)
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('./rpc-falso')
  return { ...real, ...rpcFalso(() => estado.srv) }
})
// tempo real de verdade (o servidor em memória avisa cada mudança), como no canal da loja
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  assinarLoja: (_loja: string, _t: unknown, _u: string, aoMudar: (m: { tabela: string; terminalId?: string }) => void) =>
    estado.srv.assinar((m) => aoMudar({ tabela: m.tabela, terminalId: m.venda.terminal_id })),
}))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  abrirGavetaSeDinheiro: vi.fn().mockResolvedValue('aberta'),
  imprimir: vi.fn().mockResolvedValue({ saida: 'navegador' }),
}))

const T1 = TERMINAL_01.id
const MARIANA = { id: 'c-mariana', nome: 'Mariana Albuquerque', documento: '123.456.789-09' }

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}
function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/venda']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route index element={<p>CAIXA LIVRE</p>} />
          <Route path="venda" element={<VendaEmAndamento />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}
const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const tecla = async (key: string) => {
  fireEvent.keyDown(document.body, { key })
  await esperar(6)
}
async function escolherNoMenu(nome: RegExp) {
  await tecla('F11')
  fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: nome }))
  await esperar()
}
function venda(itens: [string, number][]) {
  const v = estado.srv.abrirVenda(T1)
  for (const [p, q] of itens) estado.srv.lancar(v, p, q)
  return v
}
const botaoF6 = () => screen.getByRole('main').querySelector('button[aria-keyshortcuts="F6"]') as HTMLButtonElement

describe('D04 · menu: Troca, Devolução e Crédito do cliente', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-07 · Menu › Troca abre a janela da D18 com a venda da tela como destino; ao registrar, o cupom é relido e o crédito de troca aparece no F3', async () => {
    const v = venda([
      ['p-6264', 2],
      ['p-2210', 2],
    ]) // R$ 38,00: o crédito de R$ 30,00 cabe inteiro
    montar()
    await esperar()
    await escolherNoMenu(/^Troca\b/)
    expect(screen.getByRole('dialog', { name: 'Troca (teste)' })).toBeInTheDocument()
    expect(screen.getByTestId('troca-destino')).toHaveTextContent(v)
    // a troca grava no banco e a janela avisa a venda (aoTrocar): a D04 relê o cupom
    estado.srv.definirCreditoTroca(v, 30)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar a troca' }))
    await esperar(6)
    expect(screen.queryByRole('dialog', { name: 'Troca (teste)' })).not.toBeInTheDocument()
    expect(screen.getByText('Troca registrada: crédito de R$ 30,00 na venda aberta')).toBeInTheDocument()
    await tecla('F3')
    const pagamento = screen.getByRole('dialog', { name: 'Formas de pagamento' })
    await within(pagamento).findByRole('option', { name: 'Dinheiro' })
    const lista = within(pagamento).getByRole('region', { name: 'Pagamentos lançados' })
    expect(lista).toHaveTextContent('Crédito de troca')
    expect(lista).toHaveTextContent('30,00')
  })

  it('VE-07 · Menu › Troca com a venda ainda vazia (só o cliente): o destino é a venda vazia', async () => {
    const v = estado.srv.abrirVenda(T1)
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await escolherNoMenu(/^Troca\b/)
    expect(screen.getByTestId('troca-destino')).toHaveTextContent(v)
  })

  it('VE-07 · Menu › Devolução abre a janela da D19; ao registrar, o aviso aparece na venda e o cupom segue igual', async () => {
    venda([['p-6264', 2]])
    montar()
    await esperar()
    await escolherNoMenu(/^Devolução/)
    expect(screen.getByRole('dialog', { name: 'Devolução (teste)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar a devolução' }))
    await esperar(6)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Devolução registrada: R$ 15,00 · R$ 15,00 em Dinheiro')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Cupom' })).getAllByRole('listitem')).toHaveLength(1)
  })

  it('VE-07 · Menu › Crédito do cliente abre a janela da D21 com o cliente da venda (F1) já preenchido', async () => {
    const v = venda([['p-6264', 1]])
    estado.srv.definirCliente(v, MARIANA)
    montar()
    await esperar()
    await escolherNoMenu(/^Crédito do cliente/)
    expect(screen.getByRole('dialog', { name: 'Crédito do cliente (teste)' })).toBeInTheDocument()
    expect(screen.getByTestId('credito-cliente')).toHaveTextContent('Mariana Albuquerque')
    fireEvent.click(screen.getByRole('button', { name: 'Lançar o crédito' }))
    await esperar(6)
    expect(screen.getByText('Crédito de R$ 25,00 lançado para Mariana Albuquerque')).toBeInTheDocument()
  })

  it('VE-07 · Menu › Crédito do cliente sem cliente na venda abre a janela sem cliente (ela mesma pede)', async () => {
    venda([['p-6264', 1]])
    montar()
    await esperar()
    await escolherNoMenu(/^Crédito do cliente/)
    expect(screen.getByTestId('credito-cliente')).toHaveTextContent('sem cliente')
  })

  it('VE-07 · Esc fecha a janela do menu e volta à venda', async () => {
    venda([['p-6264', 1]])
    montar()
    await esperar()
    await escolherNoMenu(/^Devolução/)
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Cupom' })).getAllByRole('listitem')).toHaveLength(1)
  })
})

describe('D04 · F6 sem item e com Crédito de troca: desfazer a troca (D18)', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  /** Venda que só tem o Crédito de troca (troca sem produto novo). */
  function vendaSoComTroca() {
    const v = estado.srv.abrirVenda(T1)
    estado.srv.definirCreditoTroca(v, 30)
    return v
  }

  it('VE-05 · F6 abre o Sim/Não de desfazer a troca (e não o de cancelar o cupom); o botão vira "Desfazer troca"', async () => {
    const v = vendaSoComTroca()
    montar()
    await esperar()
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/venda') // a venda com crédito não volta ao Caixa livre
    expect(botaoF6()).toHaveTextContent('Desfazer troca')
    expect(botaoF6()).toBeEnabled()
    await tecla('F6')
    expect(screen.getByRole('dialog', { name: 'Desfazer troca (teste)' })).toBeInTheDocument()
    expect(screen.getByTestId('desfazer-venda')).toHaveTextContent(v)
    expect(screen.queryByRole('dialog', { name: 'Cancelar cupom' })).not.toBeInTheDocument()
  })

  it('VE-05 · desfeita a troca, a venda relê o cupom e, sem mais nada, volta ao Caixa livre', async () => {
    const v = vendaSoComTroca()
    montar()
    await esperar()
    await tecla('F6')
    estado.srv.definirCreditoTroca(v, 0) // o banco desfez
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer a troca' }))
    await esperar(8)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
  })

  it('VE-05 · Não/Esc mantém a venda como está', async () => {
    const v = vendaSoComTroca()
    montar()
    await esperar()
    await tecla('F6')
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(estado.srv.vendas.find((x) => x.id === v)!.credito_troca).toBe(30)
    expect(botaoF6()).toHaveTextContent('Desfazer troca')
  })

  it('VE-05 · o menu também oferece o Cancelar cupom da venda só com troca (abre o desfazer)', async () => {
    vendaSoComTroca()
    montar()
    await esperar()
    await tecla('F11')
    const item = within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /Cancelar cupom/ })
    expect(item).not.toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(item)
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Desfazer troca (teste)' })).toBeInTheDocument()
  })

  it('VE-05 · com itens e Crédito de troca o F6 continua cancelando o cupom (Sim/Não da moldura), não desfaz a troca', async () => {
    const v = venda([['p-6264', 1]])
    estado.srv.definirCreditoTroca(v, 3)
    montar()
    await esperar()
    expect(botaoF6()).toHaveTextContent('Cancelar cupom')
    await tecla('F6')
    expect(screen.getByRole('dialog', { name: 'Cancelar cupom' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Desfazer troca (teste)' })).not.toBeInTheDocument()
  })

  it('VE-05 · venda vazia e sem crédito: F6 não faz nada e o botão fica apagado', async () => {
    const v = estado.srv.abrirVenda(T1)
    estado.srv.definirCliente(v, MARIANA) // fica na D04 sem itens
    montar()
    await esperar()
    expect(botaoF6()).toBeDisabled()
    await tecla('F6')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('VE-05 · a venda troca por baixo (tempo real) com o Sim/Não aberto: ele fecha em vez de desfazer a troca da outra', async () => {
    const comItens = venda([['p-6264', 1]]) // Venda 1
    const soTroca = vendaSoComTroca() // Venda 2: só o Crédito de troca (a Venda 1 não está vazia, então abre outra)
    montar()
    await esperar()
    fireEvent.click(screen.getByRole('tab', { name: /Venda 2/ }))
    await esperar()
    await tecla('F6')
    expect(screen.getByTestId('desfazer-venda')).toHaveTextContent(soTroca)
    // outra janela cancela a venda da troca: a tela passa para a outra venda
    await act(async () => estado.srv.cancelarCupom(soTroca))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Desfazer troca (teste)' })).not.toBeInTheDocument())
    expect(screen.queryByTestId('desfazer-venda')).not.toBeInTheDocument()
    expect(estado.srv.vendas.find((x) => x.id === comItens)!.situacao).toBe('aberta')
  })
})
