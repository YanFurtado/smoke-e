import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import rota from './rota'
import VendaEmAndamento from './Tela'
import { criarServidorFalso, type ServidorFalso } from './servidor-falso'
import { escolherAtual } from './vendas'

// O banco desta tela é um servidor em memória com as mesmas regras das RPCs (servidor-falso.ts).
const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso }))
vi.mock('./banco', async () => {
  const { ErroRpc } = await import('@/lib/rpc')
  const { ErroFalso } = await import('./servidor-falso')
  const envolver =
    <A extends unknown[], R>(fn: (...a: A) => R) =>
    async (...a: A): Promise<R> => {
      try {
        return fn(...a)
      } catch (e) {
        if (e instanceof ErroFalso) throw new ErroRpc(e.codigo, e.message)
        throw e
      }
    }
  return {
    lerVendasAbertas: envolver((t: string, m: 'dav' | 'nfce') => estado.srv.vendasAbertas(t, m)),
    lerVenda: envolver((id: string) => estado.srv.detalhe(id)),
    abrir: envolver((t: string, m: 'dav' | 'nfce') => estado.srv.abrirVenda(t, m)),
    buscar: envolver((_loja: string, t: string) => estado.srv.buscar(t)),
    lancar: envolver((v: string, p: string, q: number) => estado.srv.lancar(v, p, q)),
    cancelarItemDaVenda: envolver((id: string) => estado.srv.cancelarItem(id)),
    cancelarCupom: envolver((id: string) => estado.srv.cancelarCupom(id)),
    assinarLoja: (_loja: string, _t: unknown, _u: string, aoMudar: (m: { tabela: string; terminalId?: string }) => void) =>
      estado.srv.assinar((m) => aoMudar({ tabela: m.tabela, terminalId: m.venda.terminal_id })),
  }
})

// D06 (cancelar item) fala com o mesmo servidor em memória
vi.mock('../D06/banco', async () => {
  const { ErroRpc } = await import('@/lib/rpc')
  const { ErroFalso } = await import('./servidor-falso')
  return {
    cancelar: async (id: string) => {
      try {
        estado.srv.cancelarItem(id)
      } catch (e) {
        if (e instanceof ErroFalso) throw new ErroRpc(e.codigo, e.message)
        throw e
      }
    },
  }
})

// Troca, Devolução e Crédito do cliente têm janelas com testes próprios; aqui só o encaixe (janelas-falsas.tsx)
vi.mock('@/apps/caixa/movimentos/D18', async () => (await import('./janelas-falsas')).d18Falso)
vi.mock('@/apps/caixa/movimentos/D19', async () => (await import('./janelas-falsas')).d19Falso)
vi.mock('@/apps/caixa/movimentos/D21', async () => (await import('./janelas-falsas')).d21Falso)

// F1 (D13) e F2 (D14) leem clientes do banco: dados de teste do D13; definir_cliente_venda vai ao servidor em memória.
const rpcCliente = vi.hoisted(() => ({ definirClienteVenda: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  return {
    ...real,
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
    definirClienteVenda: rpcCliente.definirClienteVenda,
  }
})

const T1 = TERMINAL_01.id

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar(inicio = '/caixa/venda') {
  return render(
    <MemoryRouter initialEntries={[inicio]}>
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

const esperar = async (vezes = 3) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
// a barra da própria venda (a da busca D03 vem depois, num portal)
const busca = () => screen.getAllByRole('textbox', { name: 'Buscar produto' })[0]
/** Digita na barra da venda: o 1º caractere abre a busca (D03), que pega o foco com o texto; Enter nela. */
async function digitar(texto: string) {
  fireEvent.change(busca(), { target: { value: texto } })
  await esperar()
  const naBusca = document.activeElement as HTMLInputElement
  expect(screen.getByRole('dialog', { name: 'Busca de produto' })).toContainElement(naBusca)
  expect(naBusca).toHaveValue(texto)
  fireEvent.keyDown(naBusca, { key: 'Enter' })
  // a busca fecha ao devolver o produto (ou mostra a recusa); com a máquina carregada pode demorar
  await waitFor(
    () => {
      const aberta = screen.queryByRole('dialog', { name: 'Busca de produto' })
      if (aberta && !/Só quantidade inteira/.test(aberta.textContent ?? '')) throw new Error('busca ainda aberta')
    },
    { timeout: 4000 },
  )
  await esperar(8)
}
const tecla = async (key: string) => {
  fireEvent.keyDown(document.body, { key })
  await esperar(6)
}
const linhasDoCupom = () => within(screen.getByRole('region', { name: 'Cupom' })).getAllByRole('listitem')
const barra = () => screen.getByRole('tablist', { name: 'Vendas abertas' })

/** Venda 1 do terminal 01 com os itens dados ([produto, quantidade]). */
function vendaCom(itens: [string, number][], terminal = T1, tipo: 'dav' | 'nfce' = 'dav') {
  const id = estado.srv.abrirVenda(terminal, tipo)
  for (const [p, q] of itens) estado.srv.lancar(id, p, q)
  return id
}

describe('D04 · Venda em andamento', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    rpcCliente.definirClienteVenda.mockReset().mockImplementation(async ({ p_venda_id, p_cliente_id }: { p_venda_id: string; p_cliente_id: string | null }) =>
      estado.srv.definirCliente(p_venda_id, p_cliente_id ? { id: p_cliente_id, nome: 'Mariana Albuquerque', documento: '123.456.789-09' } : null),
    )
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('rota: /caixa/venda, código D04, permissão de vender', () => {
    expect(rota).toMatchObject({ codigo: 'D04', app: 'caixa', caminho: 'venda', permissao: 'caixa.vender' })
  })

  it('VE-03 · "2*produto" lança 2 (venda gravada no servidor a cada item)', async () => {
    vendaCom([['p-4120', 1]])
    montar()
    await esperar()
    await digitar('2*6264')
    const linhas = linhasDoCupom()
    expect(linhas).toHaveLength(2)
    expect(linhas[1]).toHaveTextContent('Seda Zomo King Size Brown')
    expect(linhas[1]).toHaveTextContent('2 × 5,00')
    expect(estado.srv.vendasAbertas(T1)[0]).toMatchObject({ qtd_itens: 3, total: 25 })
    expect(busca()).toHaveValue('')
  })

  it('VE-03 · "0,5*" e "0*" recusados com aviso; nada é lançado', async () => {
    vendaCom([['p-4120', 1]])
    montar()
    await esperar()
    await digitar('0,5*6264')
    expect(screen.getByText('Só quantidade inteira maior que zero')).toBeInTheDocument()
    await tecla('Escape')
    await digitar('0*6264')
    expect(screen.getByText('Só quantidade inteira maior que zero')).toBeInTheDocument()
    expect(estado.srv.vendasAbertas(T1)[0].qtd_itens).toBe(1)
  })

  it('VE-03 · cadastro sem zeros ("7702" = 007702) e código de barras lançam direto', async () => {
    vendaCom([['p-4120', 1]])
    montar()
    await esperar()
    await digitar('7702')
    await digitar('7898950236264')
    expect(linhasDoCupom().map((l) => l.textContent)).toEqual([
      expect.stringContaining('Papelito'),
      expect.stringContaining('Piteira de vidro Squadafum 6 mm'),
      expect.stringContaining('Seda Zomo King Size Brown'),
    ])
  })

  it('VE-03 · leitor fora da barra lança o produto bipado direto', async () => {
    vendaCom([['p-4120', 1]])
    montar()
    await esperar()
    busca().blur()
    for (const ch of '7898950235514') fireEvent.keyDown(document.body, { key: ch })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    await esperar(8)
    expect(linhasDoCupom()[1]).toHaveTextContent('Essência Zomo Love 66 50 g')
    expect(linhasDoCupom()[1]).toHaveTextContent('1 × 18,00')
  })

  it('VE-03 · "-2" + Enter abre Sim/Não "Cancelar o item" só com o item 2; Sim cancela e renumera', async () => {
    vendaCom([
      ['p-6264', 2],
      ['p-4120', 1],
      ['p-2210', 1],
    ])
    montar()
    await esperar()
    await digitar('-2')
    const janela = screen.getByRole('dialog', { name: 'Cancelar o item' })
    expect(janela).toHaveTextContent('Item 002')
    expect(janela).toHaveTextContent('Papelito Marrom c/ Piteira + Bandeja')
    expect(janela).toHaveTextContent('1 × R$ 15,00 = R$ 15,00')
    expect(janela).not.toHaveTextContent('Seda')
    expect(janela).not.toHaveTextContent('Isqueiro')
    fireEvent.keyDown(document.body, { key: 's' })
    await esperar(6)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const linhas = linhasDoCupom()
    expect(linhas).toHaveLength(2)
    expect(linhas[1]).toHaveTextContent(/^002/)
    expect(linhas[1]).toHaveTextContent('Isqueiro Clipper Largo Estampado')
  })

  it('VE-03 · "-9" sem item 9 avisa; Não no Sim/Não mantém o item', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await digitar('-9')
    expect(screen.getByText('Não há item 009 no cupom')).toBeInTheDocument()
    await tecla('Escape')
    await digitar('-1')
    fireEvent.keyDown(document.body, { key: 'n' })
    await esperar()
    expect(linhasDoCupom()).toHaveLength(1)
  })

  it('VE-03 · cupom sem código de barras; último item destacado; Último item; Qtde itens; TOTAL', async () => {
    vendaCom([
      ['p-6264', 2],
      ['p-7702', 1],
    ])
    montar()
    await esperar()
    const cupom = screen.getByRole('region', { name: 'Cupom' })
    expect(cupom).toHaveTextContent('006264')
    expect(cupom).not.toHaveTextContent('7898950236264')
    const linhas = linhasDoCupom()
    expect(linhas[1]).toHaveAttribute('aria-current', 'true')
    expect(linhas[0]).not.toHaveAttribute('aria-current')
    const ultimo = screen.getByRole('region', { name: 'Último item' })
    expect(ultimo).toHaveTextContent('Piteira de vidro Squadafum 6 mm')
    expect(ultimo).toHaveTextContent('Cadastro 007702')
    expect(ultimo).toHaveTextContent('1 × R$ 25,00')
    expect(screen.getByText('Qtde itens').nextSibling).toHaveTextContent('3')
    expect(screen.getAllByText('R$ 35,00').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Formas de pagamento/ })).toHaveTextContent('Finalizar a venda')
    expect(screen.getByRole('main').querySelector('button[aria-keyshortcuts="F6"]')).toHaveTextContent('Cancelar cupom')
  })

  it('VE-02 · sem estoque na frente (pela busca): janela D05 com o fundo, produto não entra; Esc volta à busca com o cadastro selecionado', async () => {
    vendaCom([['p-9001', 1]])
    montar()
    await esperar()
    await digitar('9001')
    const aviso = screen.getByRole('dialog', { name: 'Produto sem estoque' })
    expect(aviso).toHaveTextContent('Sem estoque na frente de loja')
    expect(aviso).toHaveTextContent('Há 3 no fundo de loja: peça a reposição')
    expect(aviso).toHaveTextContent('Narguilé Triton Mini')
    expect(aviso).toHaveTextContent('O produto não entrou na venda')
    expect(linhasDoCupom()).toHaveLength(1)
    await tecla('Escape')
    expect(screen.queryByRole('dialog', { name: 'Produto sem estoque' })).not.toBeInTheDocument()
    // a busca volta com o cadastro selecionado: a próxima leitura substitui
    const el = document.activeElement as HTMLInputElement
    expect(screen.getByRole('dialog', { name: 'Busca de produto' })).toContainElement(el)
    expect(el).toHaveValue('009001')
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 6])
  })

  it('VE-02 · sem estoque na frente (pelo leitor): Esc volta à barra com o código lido selecionado', async () => {
    vendaCom([['p-9001', 1]])
    montar()
    await esperar()
    for (const ch of '7898950239001') fireEvent.keyDown(document.body, { key: ch })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Produto sem estoque' })).toBeInTheDocument(), { timeout: 4000 })
    expect(linhasDoCupom()).toHaveLength(1)
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const el = busca() as HTMLInputElement
    expect(el).toHaveFocus()
    expect(el).toHaveValue('7898950239001')
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 13])
  })

  it('VE-02 · produto em falta na frente e no fundo: "Em falta na frente e no fundo"', async () => {
    estado.srv.produtos.find((p) => p.id === 'p-9001')!.fundo = 0
    estado.srv.produtos.find((p) => p.id === 'p-9001')!.frente = 0
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await digitar('9001')
    const aviso = screen.getByRole('dialog', { name: 'Produto sem estoque' })
    expect(aviso).toHaveTextContent('Em falta na frente e no fundo')
    expect(aviso).not.toHaveTextContent('peça a reposição')
    expect(linhasDoCupom()).toHaveLength(1)
  })

  it('VE-04 · F7 guarda a atual e abre outra; não abre com a atual vazia; máximo 4', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await tecla('F7')
    expect(within(barra()).getAllByRole('tab')).toHaveLength(2)
    expect(within(barra()).getByRole('tab', { selected: true })).toHaveTextContent('Venda 2')
    expect(screen.queryAllByRole('listitem', { hidden: false }).filter((l) => l.closest('[aria-label="Cupom"]'))).toHaveLength(0)

    await tecla('F7') // a atual (Venda 2) está vazia
    expect(screen.getByText('A venda atual ainda está vazia')).toBeInTheDocument()
    expect(within(barra()).getAllByRole('tab')).toHaveLength(2)
    await tecla('Escape')

    for (const n of [2, 3, 4]) {
      await digitar('6264')
      if (n < 4) await tecla('F7')
    }
    expect(within(barra()).getAllByRole('tab')).toHaveLength(4)
    await tecla('F7')
    expect(screen.getByText('Máximo de 4 vendas abertas por caixa')).toBeInTheDocument()
    expect(estado.srv.vendasAbertas(T1)).toHaveLength(4)
  })

  it('VE-04 · F8 e clique na barra trocam de venda; cada venda guarda itens e cliente', async () => {
    const v1 = vendaCom([['p-6264', 2]])
    estado.srv.definirCliente(v1, { id: 'c1', nome: 'Mariana Albuquerque', documento: '123.456.789-09' })
    const v2 = estado.srv.abrirVenda(T1)
    estado.srv.lancar(v2, 'p-2210', 1)
    montar()
    await esperar()
    // abre na última com itens (Venda 2)
    expect(within(barra()).getByRole('tab', { selected: true })).toHaveTextContent('Venda 2')
    expect(within(barra()).getByRole('tab', { name: /Venda 1 · Mariana/ })).toHaveTextContent('2 itens · R$ 10,00')
    expect(linhasDoCupom()[0]).toHaveTextContent('Isqueiro')
    expect(screen.getByText('Consumidor não identificado')).toBeInTheDocument()

    await tecla('F8')
    expect(within(barra()).getByRole('tab', { selected: true })).toHaveTextContent('Venda 1 · Mariana')
    expect(linhasDoCupom()[0]).toHaveTextContent('Seda')
    expect(screen.getByRole('region', { name: 'Cupom' })).toHaveTextContent('Mariana Albuquerque')
    expect(screen.getByRole('region', { name: 'Cupom' })).toHaveTextContent('123.456.789-09')

    fireEvent.click(within(barra()).getByRole('tab', { name: /Venda 2/ }))
    await esperar(6)
    expect(within(barra()).getByRole('tab', { selected: true })).toHaveTextContent('Venda 2')
    expect(linhasDoCupom()[0]).toHaveTextContent('Isqueiro')
  })

  it('VE-04 · DAV e NFC-e não se misturam; venda de outro terminal não aparece', async () => {
    vendaCom([['p-6264', 1]])
    vendaCom([['p-2210', 1]], T1, 'nfce')
    vendaCom([['p-4120', 1]], 'term-pnz-02')
    montar()
    await esperar()
    expect(within(barra()).getAllByRole('tab')).toHaveLength(1)
    expect(linhasDoCupom()).toHaveLength(1)
    expect(linhasDoCupom()[0]).toHaveTextContent('Seda')
  })

  it('VE-04 · tempo real: item lançado noutra janela do mesmo terminal aparece no cupom', async () => {
    const v1 = vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await act(async () => void estado.srv.lancar(v1, 'p-7702', 1))
    await esperar()
    expect(linhasDoCupom()).toHaveLength(2)
    expect(screen.getByRole('region', { name: 'Último item' })).toHaveTextContent('Piteira de vidro')
  })

  it('VE-04 · reserva entre terminais: a última unidade reservada no terminal 02 não entra no 01', async () => {
    vendaCom([['p-9001', 1]], 'term-pnz-02')
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await digitar('9001')
    expect(screen.getByRole('dialog', { name: 'Produto sem estoque' })).toHaveTextContent('Há 3 no fundo de loja: peça a reposição')
    expect(screen.getByRole('dialog', { name: 'Produto sem estoque' })).toHaveTextContent('Reservado em vendas abertas')
    expect(linhasDoCupom()).toHaveLength(1)
  })

  it('F6 cancela o cupom (Sim/Não); sem outra venda com itens volta para o Caixa livre', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await tecla('F6')
    expect(screen.getByRole('dialog', { name: 'Cancelar cupom' })).toHaveTextContent('Deseja cancelar o cupom?')
    fireEvent.keyDown(document.body, { key: 'Enter' })
    await esperar(8)
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
  })

  it('F6 com outra venda com itens volta para ela', async () => {
    vendaCom([['p-6264', 1]])
    const v2 = estado.srv.abrirVenda(T1)
    estado.srv.lancar(v2, 'p-2210', 1)
    montar()
    await esperar()
    await tecla('F6')
    fireEvent.keyDown(document.body, { key: 's' })
    await esperar(8)
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/venda')
    expect(within(barra()).getAllByRole('tab')).toHaveLength(1)
    expect(linhasDoCupom()[0]).toHaveTextContent('Seda')
  })

  it('sem venda com itens a D04 volta para o Caixa livre', async () => {
    montar()
    await esperar()
    expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/)
  })

  it('VE-07 · rodapé com F1, F3, F6, F7, F8, F10, F11; F2, F4 e F5 não fazem nada', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    const rodape = screen.getByRole('contentinfo')
    expect(within(rodape).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'F1Cliente',
      'F3Pagamento',
      'F6Cancelar cupom',
      'F7Nova venda',
      'F8Trocar venda',
      'F10Alterar valor',
      'F11Menu',
    ])
    for (const k of ['F2', 'F4', 'F5']) await tecla(k)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(barra()).getAllByRole('tab')).toHaveLength(1)
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/venda')
  })

  it('escolherAtual: a lembrada se ainda aberta, senão a última com itens, senão a primeira', () => {
    const v = (id: string, qtd_itens: number) => ({ id, qtd_itens }) as Parameters<typeof escolherAtual>[0][number]
    expect(escolherAtual([v('a', 1), v('b', 2), v('c', 0)], 'a')?.id).toBe('a')
    expect(escolherAtual([v('a', 1), v('b', 2), v('c', 0)], 'x')?.id).toBe('b')
    expect(escolherAtual([v('c', 0)], null)?.id).toBe('c')
    expect(escolherAtual([], null)).toBeNull()
  })

  it('VE-07 · F1 abre Identificar cliente (D13); Enter põe o cliente na venda e ele aparece no cupom e na barra', async () => {
    const v1 = vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await tecla('F1')
    const janela = screen.getByRole('dialog', { name: 'Identificar cliente' })
    fireEvent.change(within(janela).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'mariana' } })
    await within(janela).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' })
    await waitFor(() => expect(rpcCliente.definirClienteVenda).toHaveBeenCalledWith({ p_venda_id: v1, p_cliente_id: 'c-mariana' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Identificar cliente' })).not.toBeInTheDocument())
    await esperar()
    expect(screen.getByRole('region', { name: 'Cupom' })).toHaveTextContent('Mariana Albuquerque')
    expect(within(barra()).getByRole('tab', { selected: true })).toHaveTextContent('Venda 1 · Mariana')
  })

  it('VE-07 · F2 dentro do F1 abre o Cadastro rápido (D14) com o que foi digitado; Esc volta ao F1', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await tecla('F1')
    const janela = screen.getByRole('dialog', { name: 'Identificar cliente' })
    fireEvent.change(within(janela).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'Joana Prado' } })
    await esperar()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F2' })
    await esperar()
    const cadastro = screen.getByRole('dialog', { name: 'Novo cliente' })
    expect(within(cadastro).getByDisplayValue('Joana Prado')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Identificar cliente' })).not.toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Novo cliente' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('dialog', { name: 'Identificar cliente' })).getByRole('searchbox', { name: 'Buscar cliente' })).toHaveValue('Joana Prado')
  })

  it('VE-07 · F11 abre o menu (D11): Trocar de venda apagada com uma venda só; Troca abre a janela da D18; Identifica cliente abre o F1', async () => {
    vendaCom([['p-6264', 1]])
    montar()
    await esperar()
    await tecla('F11')
    const menu = screen.getByRole('menu', { name: 'Menu principal' })
    expect(within(menu).getByRole('menuitem', { name: /Trocar de venda/ })).toHaveAttribute('aria-disabled', 'true')
    expect(within(menu).getByRole('menuitem', { name: /Sangria/ })).not.toHaveAttribute('aria-disabled')
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Troca' }))
    await esperar()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Troca (teste)' })).toBeInTheDocument()
    await tecla('Escape')

    fireEvent.click(screen.getByRole('button', { name: 'Menu principal' })) // o ☰ ao lado da busca
    await esperar()
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Identifica cliente/ }))
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Identificar cliente' })).toBeInTheDocument()
  })
})
