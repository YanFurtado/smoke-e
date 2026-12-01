import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { useTeclas } from '@/ui'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { BuscaProduto, interpretarTexto, MSG_QUANTIDADE, type ProdutoBusca } from '.'
import { buscaFalsa, PRODUTOS_TESTE } from './dados-teste'
import rota from './rota'

const rpc = vi.hoisted(() => ({ buscarProdutos: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), buscarProdutos: rpc.buscarProdutos }))
vi.mock('./tempoReal', () => ({ useEstoqueAoVivo: () => undefined }))

interface Montagem {
  termo?: string
  selecionarTexto?: boolean
  buscar?: (t: string) => Promise<ProdutoBusca[]>
}

/** Tela de trás com Esc e Enter próprios (para ver que não disparam com a busca aberta). */
function Venda({ termo = '', selecionarTexto, buscar, aoEscolher, aoFechar, aoCancelarItem, escDaVenda }: Montagem & {
  aoEscolher: (p: ProdutoBusca, q: number) => void
  aoFechar: () => void
  aoCancelarItem: (n: number) => void
  escDaVenda: () => void
}) {
  const [aberta, setAberta] = useState(true)
  useTeclas({ Esc: escDaVenda, F3: escDaVenda })
  return (
    <main>
      <input aria-label="Busca da venda" />
      <BuscaProduto
        aberta={aberta}
        termoInicial={termo}
        selecionarTexto={selecionarTexto}
        buscar={buscar}
        aoEscolher={aoEscolher}
        aoCancelarItem={aoCancelarItem}
        aoFechar={() => {
          aoFechar()
          setAberta(false)
        }}
      />
    </main>
  )
}

function montar(m: Montagem = {}) {
  const fns = { aoEscolher: vi.fn(), aoFechar: vi.fn(), aoCancelarItem: vi.fn(), escDaVenda: vi.fn() }
  const buscar = m.buscar ?? vi.fn(async (t: string) => buscaFalsa(t))
  const r = render(<Venda {...m} buscar={buscar} {...fns} />)
  const campo = () => within(screen.getByRole('dialog', { name: 'Busca de produto' })).getByRole('textbox', { name: 'Buscar produto' })
  const tecla = (key: string, alvo: HTMLElement = campo()) => fireEvent.keyDown(alvo, { key })
  const selecionado = () => screen.getByRole('grid', { name: 'Produtos encontrados' }).querySelector('[aria-selected="true"]')?.textContent ?? ''
  return { ...r, ...fns, buscar, campo, tecla, selecionado }
}

const grade = () => screen.getByRole('grid', { name: 'Produtos encontrados' })
const naLista = async (t: string) => within(await screen.findByRole('grid', { name: 'Produtos encontrados' })).findByText(t)
const naListaJa = (t: string) => within(grade()).getByText(t)
const naListaTalvez = (t: string) => within(grade()).queryByText(t)

const nomes = () =>
  within(screen.getByRole('grid', { name: 'Produtos encontrados' }))
    .getAllByRole('row')
    .slice(1)
    .map((l) => within(l).getAllByRole('gridcell')[1].textContent)

describe('D03 · Busca de produto', () => {
  beforeEach(() => {
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    rpc.buscarProdutos.mockReset()
  })
  afterEach(() => reiniciarSessaoTeste())

  it('rota de desenvolvimento: D03 em /caixa/busca, permissão de vender', () => {
    expect(rota).toMatchObject({ codigo: 'D03', app: 'caixa', caminho: 'busca', permissao: 'caixa.vender' })
  })

  it('VE-02 · pergunta ao banco (buscar_produtos) com o texto e a loja da sessão; "essencia" encontra "Essência"', async () => {
    rpc.buscarProdutos.mockImplementation(async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto))
    render(<BuscaProduto aberta termoInicial="essencia" aoEscolher={vi.fn()} aoFechar={vi.fn()} />)
    expect(await naLista('Essência Zomo Love 66 50 g')).toBeInTheDocument()
    expect(rpc.buscarProdutos).toHaveBeenLastCalledWith({ p_loja_id: LOJA_PNZ.id, p_texto: 'essencia', p_limite: 50 })
    expect(naListaJa('Essência Zomo Strong Mint 50 g')).toBeInTheDocument()
    expect(naListaTalvez('Essência Zomo Antiga 50 g')).not.toBeInTheDocument() // inativo
  })

  it('VE-02 · "6264" encontra "006264" e o código de barras encontra o produto', async () => {
    const t = montar({ termo: '6264' })
    expect(await naLista('Seda Zomo King Size Brown')).toBeInTheDocument()
    fireEvent.change(t.campo(), { target: { value: '7891991010474' } })
    expect(await naLista('Carvão de coco Zomo 1 kg')).toBeInTheDocument()
    expect(t.buscar).toHaveBeenLastCalledWith('7891991010474')
  })

  it('VE-02 · lista alfabética com nome, preço, estoque (frente − reservado), ID, GTIN e unidade; detalhes ao lado', async () => {
    montar({ termo: 'zomo' })
    await naLista('Carvão de coco Zomo 1 kg')
    expect(nomes()).toEqual([
      'Caixa c/50 Seda Zomo KS Brown',
      'Carvão de coco Zomo 1 kg',
      'Essência Zomo Love 66 50 g',
      'Essência Zomo Strong Mint 50 g',
      'Seda Zomo King Size Brown',
      'Seda Zomo King Size Rosa',
    ])
    const grade = screen.getByRole('grid', { name: 'Produtos encontrados' })
    expect(within(grade).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['', 'Produto', 'Preço', 'Estoque', 'ID', 'GTIN', 'Un.'])
    const seda = within(grade).getByText('Seda Zomo King Size Brown').closest('[role="row"]') as HTMLElement
    expect(within(seda).getAllByRole('gridcell').map((c) => c.textContent)).toEqual(['ZOM', 'Seda Zomo King Size Brown', '5,00', '42', '006264', '7898920550018', 'UN'])
    // o primeiro vem selecionado e os detalhes mostram frente, fundo e preço
    const detalhes = screen.getByRole('complementary', { name: 'Detalhes do produto' })
    expect(within(detalhes).getByRole('heading')).toHaveTextContent('Caixa c/50 Seda Zomo KS Brown')
    expect(detalhes).toHaveTextContent('R$ 120,00')
    expect(detalhes).toHaveTextContent('Frente de loja2')
    expect(detalhes).toHaveTextContent('Fundo de loja6')
  })

  it('VE-02 · sem estoque na frente aparece em vermelho; reservado em outra venda aparece nos detalhes', async () => {
    const t = montar({ termo: 'zomo' })
    await naLista('Essência Zomo Strong Mint 50 g')
    const mint = naListaJa('Essência Zomo Strong Mint 50 g').closest('[role="row"]') as HTMLElement
    expect(within(mint).getByText('0')).toHaveClass('text-erro')
    fireEvent.click(naListaJa('Seda Zomo King Size Brown'))
    expect(t.selecionado()).toContain('Seda Zomo King Size Brown')
    const detalhes = screen.getByRole('complementary', { name: 'Detalhes do produto' })
    expect(detalhes).toHaveTextContent('Frente de loja42')
    expect(detalhes).toHaveTextContent('Reservado em outras vendas2')
  })

  it('VE-02 · ↑ ↓ Home End PgUp PgDn com o foco na busca', async () => {
    const t = montar({ termo: 'zomo' })
    await naLista('Carvão de coco Zomo 1 kg')
    expect(t.campo()).toHaveFocus()
    expect(t.selecionado()).toContain('Caixa c/50')
    t.tecla('ArrowDown')
    expect(t.selecionado()).toContain('Carvão de coco')
    t.tecla('ArrowDown')
    t.tecla('ArrowUp')
    expect(t.selecionado()).toContain('Carvão de coco')
    t.tecla('End')
    expect(t.selecionado()).toContain('King Size Rosa')
    t.tecla('Home')
    expect(t.selecionado()).toContain('Caixa c/50')
    t.tecla('PageDown')
    expect(t.selecionado()).toContain('King Size Rosa') // pula 10, para no último
    t.tecla('PageUp')
    expect(t.selecionado()).toContain('Caixa c/50')
    expect(t.campo()).toHaveFocus()
  })

  it('VE-02 · Enter devolve o produto selecionado com quantidade 1; nada é lançado aqui', async () => {
    const t = montar({ termo: 'zomo' })
    await naLista('Carvão de coco Zomo 1 kg')
    t.tecla('ArrowDown')
    t.tecla('Enter')
    expect(t.aoEscolher).toHaveBeenCalledTimes(1)
    expect(t.aoEscolher.mock.calls[0][0]).toMatchObject({ codigo_formatado: '004401', descricao: 'Carvão de coco Zomo 1 kg' })
    expect(t.aoEscolher.mock.calls[0][1]).toBe(1)
    expect(t.escDaVenda).not.toHaveBeenCalled()
  })

  it('VE-02 · clique duplo devolve o produto', async () => {
    const t = montar({ termo: 'zomo' })
    fireEvent.doubleClick(await naLista('Seda Zomo King Size Rosa'))
    expect(t.aoEscolher.mock.calls[0][0]).toMatchObject({ codigo_formatado: '006265' })
  })

  it('VE-02 · leitor: código de barras exato + Enter devolve na hora, antes da lista chegar', async () => {
    let soltar: () => void = () => undefined
    const buscar = vi.fn((t: string) => new Promise<ProdutoBusca[]>((ok) => (soltar = () => ok(buscaFalsa(t)))))
    const t = montar({ buscar })
    fireEvent.change(t.campo(), { target: { value: '7898920550025' } })
    t.tecla('Enter') // o leitor manda o Enter junto
    expect(buscar).toHaveBeenCalledWith('7898920550025')
    await act(async () => soltar())
    await waitFor(() => expect(t.aoEscolher).toHaveBeenCalledTimes(1))
    expect(t.aoEscolher.mock.calls[0]).toEqual([expect.objectContaining({ descricao: 'Seda Zomo King Size Rosa', exato: true }), 1])
  })

  it('VE-02 · Enter logo depois de digitar o código lança mesmo se a busca automática sair antes da resposta', async () => {
    // banco lento (máquina carregada): a resposta do Enter chega depois que a busca automática (60 ms) já saiu
    const buscar = vi.fn((t: string) => new Promise<ProdutoBusca[]>((ok) => setTimeout(() => ok(buscaFalsa(t)), 150)))
    const t = montar({ buscar })
    fireEvent.change(t.campo(), { target: { value: '7898920550025' } })
    t.tecla('Enter')
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(2), { timeout: 1000 })
    await waitFor(() => expect(t.aoEscolher).toHaveBeenCalledTimes(1), { timeout: 1000 })
    expect(t.aoEscolher.mock.calls[0]).toEqual([expect.objectContaining({ exato: true }), 1])
  })

  it('VE-02 · cadastro exato sem os zeros + Enter devolve o produto', async () => {
    const t = montar()
    fireEvent.change(t.campo(), { target: { value: '5514' } })
    t.tecla('Enter')
    await waitFor(() => expect(t.aoEscolher).toHaveBeenCalledTimes(1))
    expect(t.aoEscolher.mock.calls[0][0]).toMatchObject({ codigo_formatado: '005514' })
  })

  it('VE-02 · nome + Enter antes da lista chegar não devolve nada: mostra a lista', async () => {
    const t = montar()
    fireEvent.change(t.campo(), { target: { value: 'seda' } })
    t.tecla('Enter')
    expect(await naLista('Seda Zomo King Size Rosa')).toBeInTheDocument()
    expect(t.aoEscolher).not.toHaveBeenCalled()
  })

  it('VE-03 · "2*seda" devolve quantidade 2', async () => {
    const t = montar({ termo: '2*seda rosa' })
    await naLista('Seda Zomo King Size Rosa')
    expect(t.buscar).toHaveBeenLastCalledWith('seda rosa')
    expect(screen.getByRole('complementary', { name: 'Detalhes do produto' })).toHaveTextContent('Quantidade2 × 5,00 = 10,00')
    t.tecla('Enter')
    expect(t.aoEscolher.mock.calls[0]).toEqual([expect.objectContaining({ codigo_formatado: '006265' }), 2])
  })

  it('VE-03 · "0*" e "0,5*" recusados com aviso, sem buscar', async () => {
    const t = montar({ termo: '0*seda' })
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_QUANTIDADE)
    fireEvent.change(t.campo(), { target: { value: '0,5*seda' } })
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_QUANTIDADE)
    t.tecla('Enter')
    await new Promise((r) => setTimeout(r, 250))
    expect(t.buscar).not.toHaveBeenCalled()
    expect(t.aoEscolher).not.toHaveBeenCalled()
  })

  it('"-2" + Enter com a busca aberta pede o cancelamento do item 2 à tela de venda', async () => {
    const t = montar()
    fireEvent.change(t.campo(), { target: { value: '-2' } })
    t.tecla('Enter')
    expect(t.aoCancelarItem).toHaveBeenCalledWith(2)
    expect(t.buscar).not.toHaveBeenCalled()
  })

  it('VE-01 · Esc fecha e volta: o Esc e o F3 da tela de trás não disparam; o foco volta para a busca da venda', async () => {
    const t = montar({ termo: 'zomo' })
    await naLista('Carvão de coco Zomo 1 kg')
    fireEvent.keyDown(t.campo(), { key: 'F3' })
    expect(t.escDaVenda).not.toHaveBeenCalled()
    fireEvent.keyDown(t.campo(), { key: 'Escape' })
    expect(t.aoFechar).toHaveBeenCalledTimes(1)
    expect(t.escDaVenda).not.toHaveBeenCalled()
    expect(t.aoEscolher).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('abre com o cursor no fim do texto; com selecionarTexto, o texto todo selecionado (a próxima leitura substitui)', async () => {
    const a = montar({ termo: 'zomo' })
    let campo = a.campo() as HTMLInputElement
    expect(campo).toHaveFocus()
    expect([campo.selectionStart, campo.selectionEnd]).toEqual([4, 4])
    a.unmount()
    const b = montar({ termo: '5510', selecionarTexto: true })
    campo = b.campo() as HTMLInputElement
    expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, 4])
    await naLista('Essência Zomo Strong Mint 50 g')
  })

  it('nenhum produto: avisa sem inventar; erro do banco mostra a mensagem', async () => {
    const t = montar({ termo: 'xyzw' })
    expect(await screen.findByText('Nenhum produto ativo encontrado para "xyzw"')).toBeInTheDocument()
    t.unmount()
    const { ErroRpc } = await import('@/lib/rpc')
    montar({ termo: 'seda', buscar: async () => Promise.reject(new ErroRpc('sem_conexao', 'Sem conexão com o servidor')) })
    expect(await screen.findByText('Sem conexão com o servidor')).toBeInTheDocument()
  })

  it('a quantidade de cada produto continua sendo a do banco (sem conta no cliente)', () => {
    // disponível = frente − reservado vem pronto da RPC; a tela só mostra
    expect(PRODUTOS_TESTE.find((p) => p.codigo === 6264)?.disponivel).toBe(42)
  })
})

describe('D03 · texto da busca', () => {
  it.each([
    ['zomo', { tipo: 'busca', termo: 'zomo', quantidade: 1 }],
    ['  2*seda rosa ', { tipo: 'busca', termo: 'seda rosa', quantidade: 2 }],
    ['12 * 789', { tipo: 'busca', termo: '789', quantidade: 12 }],
    ['0*seda', { tipo: 'quantidade_invalida', mensagem: MSG_QUANTIDADE }],
    ['0,5*seda', { tipo: 'quantidade_invalida', mensagem: MSG_QUANTIDADE }],
    ['1.5*', { tipo: 'quantidade_invalida', mensagem: MSG_QUANTIDADE }],
    ['-2', { tipo: 'cancelar', numero: 2 }],
    ['2*', { tipo: 'vazio' }],
    ['   ', { tipo: 'vazio' }],
  ])('"%s"', (texto, esperado) => {
    expect(interpretarTexto(texto)).toEqual(esperado)
  })
})
