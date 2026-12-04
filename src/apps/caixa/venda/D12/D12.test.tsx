// D12 · Alterar valor do item (F10) e Observação no cupom (F9) na venda de verdade (D04 + moldura), com o servidor em
// memória que segue as regras de alterar_preco_item (desconto contra a tabela, limite do item, token de uso único)
// e de finalizar_venda (desconto total = itens + F8). O limite e o token são do banco; aqui se prova o que a tela
// manda, mostra e pede.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '../D04/Tela'
import { criarServidorFalso, type ServidorFalso } from '../D04/servidor-falso'
import { efeitoDoPreco, lerNumeroDoItem, limiteDoItem, textoPct } from './calculo'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso, preco: [] as Record<string, unknown>[], obs: [] as Record<string, unknown>[] }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('../D04/rpc-falso')
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const falso = rpcFalso(() => estado.srv)
  return {
    ...real,
    ...falso,
    alterarPrecoItem: async (a: Record<string, unknown>) => {
      estado.preco.push(a)
      return falso.alterarPrecoItem(a)
    },
    definirObservacaoVenda: async (a: Record<string, unknown>) => {
      estado.obs.push(a)
      return falso.definirObservacaoVenda(a)
    },
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
  }
})
// tempo real de verdade (o servidor em memória avisa cada mudança), como no canal da loja
vi.mock('../D04/banco', async (original) => ({
  ...(await original<typeof import('../D04/banco')>()),
  assinarLoja: (_loja: string, _t: unknown, _u: string, aoMudar: (m: { tabela: string; terminalId?: string }) => void) =>
    estado.srv.assinar((m) => aoMudar({ tabela: m.tabela, terminalId: m.venda.terminal_id })),
}))
// o limite vem de configuracoes (REST) e do cadastro; aqui, do servidor em memória (padrão da loja: 5%)
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  lerLimite: async (_loja: string, p: { id: string }) => estado.srv.produtos.find((x) => x.id === p.id)?.desconto_max || 5,
}))
const disp = vi.hoisted(() => ({ gaveta: vi.fn(), imprimir: vi.fn() }))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  abrirGavetaSeDinheiro: disp.gaveta,
  imprimir: disp.imprimir,
}))

const T1 = TERMINAL_01.id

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
const tecla = async (key: string, alvo: Element = document.body) => {
  fireEvent.keyDown(alvo, { key })
  await esperar(6)
}
const janela = () => screen.getByRole('dialog', { name: 'Alterar valor do item' })
const campoNumero = () => within(janela()).getByRole('textbox', { name: '1. Número do item' })
const campoPreco = () => within(janela()).getByRole('textbox', { name: '2. Novo preço unitário' })
const efeito = () => within(janela()).getByLabelText('Efeito da troca de valor')
const linha = (rotulo: string) => (within(efeito()).getByText(rotulo).nextElementSibling as HTMLElement)
const senha = () => screen.getByRole('dialog', { name: 'Senha do supervisor' })
const linhasDoCupom = () => within(screen.getByRole('region', { name: 'Cupom' })).getAllByRole('listitem')

/** Venda de R$ 100,00 (7 itens, 5 linhas) no terminal 01, como a prévia do FigCraft. */
function vendaDe100() {
  const v = estado.srv.abrirVenda(T1)
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    estado.srv.lancar(v, p, q)
  return v
}
const itemDe = (v: string, n: number) => estado.srv.vendas.find((x) => x.id === v)!.itens.filter((i) => !i.cancelado)[n - 1]

async function abrirF10(numero?: string) {
  await tecla('F10')
  expect(janela()).toBeInTheDocument()
  if (numero) fireEvent.change(campoNumero(), { target: { value: numero } })
  await esperar()
}
async function digitarPreco(preco: string) {
  fireEvent.change(campoPreco(), { target: { value: preco } })
  await esperar()
}
const confirmar = async () => {
  fireEvent.click(within(janela()).getByRole('button', { name: /Confirmar/ }))
  await esperar(8)
}

describe('D12 · Alterar valor do item (F10)', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.preco = []
    estado.obs = []
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    try {
      sessionStorage.clear()
    } catch {
      /* sem armazenamento */
    }
  })
  afterEach(() => reiniciarSessaoTeste())

  it('VE-07 · F10 pede o número do item (já vem o último) e o novo preço; mostra o efeito: 4 × R$ 18,00 → 16,50 = desconto de 1,50 · 8,3%, total 100,00 → 97,00', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirF10()
    expect(campoNumero()).toHaveValue('5') // o último item
    expect(janela()).toHaveTextContent('Piteira de vidro Squadafum 6 mm')
    fireEvent.change(campoNumero(), { target: { value: '4' } })
    await esperar()
    expect(janela()).toHaveTextContent('Essência Zomo Love 66 50 g')
    expect(janela()).toHaveTextContent('Item 004 · 2 × R$ 18,00')
    expect(campoPreco()).toBeEnabled()
    await digitarPreco('16,50')
    expect(linha('Preço atual')).toHaveTextContent('18,00')
    expect(linha('Novo preço')).toHaveTextContent('16,50')
    expect(linha('Desconto por unidade')).toHaveTextContent('1,50 · 8,3%')
    expect(linha('Desconto no item (2 un.)')).toHaveTextContent('3,00')
    expect(linha('Total da venda')).toHaveTextContent('100,00 → 97,00')
    // passou do máximo sem senha (5%): avisa antes de confirmar
    expect(within(janela()).getByRole('status')).toHaveTextContent('Desconto de 8,3% passa do máximo sem senha (5%)')
    expect(within(janela()).getByRole('status')).toHaveTextContent('Ao confirmar, o caixa pede a senha do supervisor')
  })

  it('VE-07 · Enter no número vai para o preço; Enter no preço confirma (só teclado)', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10()
    expect(campoNumero()).toHaveFocus()
    fireEvent.change(campoNumero(), { target: { value: '3' } })
    fireEvent.keyDown(campoNumero(), { key: 'Enter' })
    await esperar()
    expect(campoPreco()).toHaveFocus()
    fireEvent.change(campoPreco(), { target: { value: '13,50' } }) // 14,00 → 13,50 = 3,57%
    fireEvent.submit(campoPreco().closest('form')!) // Enter dentro do campo envia o formulário
    await esperar(8)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(itemDe(v, 3).preco).toBe(13.5)
    expect(estado.preco).toEqual([{ p_item_id: itemDe(v, 3).id, p_preco_unitario: 13.5 }])
  })

  it('VE-07 · abaixo do limite não pede senha: grava na hora (3,3%), cupom e total mudam', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('17,40') // 18,00 → 17,40 = 3,33%
    expect(within(janela()).queryByRole('status')).not.toBeInTheDocument()
    expect(linha('Desconto por unidade')).toHaveTextContent('0,60 · 3,3%')
    await confirmar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(estado.preco).toHaveLength(1)
    expect(estado.preco[0]).not.toHaveProperty('p_token')
    expect(itemDe(v, 4).preco).toBe(17.4)
    await waitFor(() => expect(linhasDoCupom()[3]).toHaveTextContent('2 × 17,40'))
    expect(screen.getAllByText('R$ 98,80').length).toBeGreaterThan(0)
  })

  it('VE-07 · acima do limite (8,3%) pede a senha do supervisor na hora; errada recusada; certa grava com o token de uso único', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('16,50')
    await confirmar()
    // 1ª tentativa sem token, o banco recusa e a D09 abre com o motivo
    expect(estado.preco).toHaveLength(1)
    expect(estado.preco[0]).not.toHaveProperty('p_token')
    expect(senha()).toHaveTextContent('Desconto de 8,3% acima do limite de 5%')
    expect(senha()).toHaveTextContent('Item 004 · Essência Zomo Love 66 50 g · 18,00 → 16,50')
    await within(senha()).findByText('Carla')
    expect(itemDe(v, 4).preco).toBe(18)

    const autorizar = () => fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '9999' } })
    autorizar()
    await esperar(8)
    expect(within(senha()).getByText('Senha incorreta')).toBeInTheDocument()
    expect(estado.preco).toHaveLength(1)
    expect(itemDe(v, 4).preco).toBe(18)

    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    autorizar()
    await esperar(10)
    expect(estado.preco).toHaveLength(2)
    expect(estado.preco[1]).toMatchObject({ p_preco_unitario: 16.5, p_token: expect.stringMatching(/^tok-/) })
    expect(itemDe(v, 4)).toMatchObject({ preco: 16.5, autorizado: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(linhasDoCupom()[3]).toHaveTextContent('2 × 16,50'))
  })

  it('VE-07 · Esc na senha volta ao F10 sem alterar; Esc de novo fecha', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('16,50')
    await confirmar()
    await within(senha()).findByText('Carla')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(janela()).toBeInTheDocument()
    expect(campoPreco()).toHaveValue('16,50')
    expect(itemDe(v, 4).preco).toBe(18)
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(itemDe(v, 4).preco).toBe(18)
  })

  it('VE-07 · o item escolhido vale pelo id: com o cupom renumerado por baixo (item 1 cancelado), a troca vai para a Essência (agora item 3) e não para a Piteira que passou a ser o 4', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    fireEvent.keyDown(campoNumero(), { key: 'Enter' }) // fixa o item 4 (Essência Zomo Love)
    await esperar()
    const essencia = itemDe(v, 4)
    const piteira = itemDe(v, 5)
    await digitarPreco('17,40')
    // outra janela do mesmo terminal cancela o item 1: o cupom é renumerado
    await act(async () => void estado.srv.cancelarItem(itemDe(v, 1).id))
    await waitFor(() => expect(campoNumero()).toHaveValue('3'))
    expect(janela()).toHaveTextContent('Essência Zomo Love 66 50 g')
    expect(janela()).toHaveTextContent('Item 003 · 2 × R$ 18,00')
    await confirmar()
    expect(estado.preco).toEqual([{ p_item_id: essencia.id, p_preco_unitario: 17.4 }])
    expect(essencia.preco).toBe(17.4)
    expect(piteira.preco).toBe(25) // o item que passou a ser o 4 não foi tocado
  })

  it('VE-07 · o item escolhido saiu do cupom (cancelado noutra janela): avisa, bloqueia o preço e não altera nenhum outro item', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    fireEvent.keyDown(campoNumero(), { key: 'Enter' })
    await esperar()
    await digitarPreco('17,40')
    await act(async () => void estado.srv.cancelarItem(itemDe(v, 4).id))
    await waitFor(() => expect(janela()).toHaveTextContent('O item saiu do cupom. Escolha o item de novo'))
    expect(campoPreco()).toBeDisabled()
    expect(within(janela()).getByRole('button', { name: /Confirmar/ })).toBeDisabled()
    fireEvent.keyDown(campoNumero(), { key: 'Enter' })
    await esperar()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('O item saiu do cupom')
    expect(estado.preco).toHaveLength(0)
    // escolher de novo (número digitado) volta a valer pelo número
    fireEvent.change(campoNumero(), { target: { value: '3' } })
    await esperar()
    expect(janela()).toHaveTextContent('Isqueiro Clipper Largo Estampado')
    expect(campoPreco()).toBeEnabled()
  })

  it('VE-07 · digitar só o número e passar direto ao preço (toque) também fixa o item', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('2')
    fireEvent.focus(campoPreco()) // toque no campo de preço, sem Enter no número
    const papelito = itemDe(v, 2)
    await act(async () => void estado.srv.cancelarItem(itemDe(v, 1).id)) // o Papelito passa a ser o 1
    await waitFor(() => expect(campoNumero()).toHaveValue('1'))
    await digitarPreco('14,50')
    await confirmar()
    expect(estado.preco[0]).toMatchObject({ p_item_id: papelito.id, p_preco_unitario: 14.5 })
  })

  it('VE-07 · limite do próprio produto vale no lugar do da loja (produto com 10%: 8,3% passa sem senha)', async () => {
    estado.srv.produtos.find((p) => p.id === 'p-5514')!.desconto_max = 10
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('16,50')
    await waitFor(() => expect(within(janela()).queryByRole('status')).not.toBeInTheDocument())
    await confirmar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(estado.preco[0]).not.toHaveProperty('p_token')
    expect(itemDe(v, 4).preco).toBe(16.5)
  })

  it('VE-07 · número de item que não existe avisa e o preço fica bloqueado; preço inválido não chama o banco', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirF10('9')
    expect(janela()).toHaveTextContent('Não há item 009 no cupom')
    expect(campoPreco()).toBeDisabled()
    fireEvent.keyDown(campoNumero(), { key: 'Enter' })
    await esperar()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Não há item 009 no cupom')
    fireEvent.change(campoNumero(), { target: { value: '2' } })
    await esperar()
    expect(campoPreco()).toBeEnabled()
    await digitarPreco('0')
    fireEvent.submit(campoPreco().closest('form')!)
    await esperar()
    expect(within(janela()).getByRole('alert')).toHaveTextContent('Informe o novo preço unitário, maior que zero')
    await digitarPreco('abc')
    fireEvent.submit(campoPreco().closest('form')!)
    await esperar()
    expect(estado.preco).toHaveLength(0)
  })

  it('VE-07 · preço mais alto que a tabela não é desconto: "sem desconto" e o total sobe', async () => {
    vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('20')
    expect(linha('Desconto por unidade')).toHaveTextContent('sem desconto')
    expect(linha('Total da venda')).toHaveTextContent('100,00 → 104,00')
    expect(within(janela()).queryByRole('status')).not.toBeInTheDocument()
  })

  it('VE-07 · F10 sem item no cupom não abre: avisa', async () => {
    estado.srv.abrirVenda(T1)
    montar()
    await esperar()
    await tecla('F10')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('VE-05 · desconto total soma os itens (F10) e o F8: 3,3% no item + 3% no F8 = 6,3% pede a senha ao finalizar; item já autorizado pelo F10 não pede de novo', async () => {
    // (a) F10 dentro do limite + F8 dentro do limite, somados passam de 5%
    const v1 = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('17,40')
    await confirmar() // 1,20 de desconto no item (1,2%)
    expect(itemDe(v1, 4).preco).toBe(17.4)
    // F8 de R$ 5,00 no pagamento: 1,2% + 5% = 6,2% passa do limite, com desconto F8 > 0
    await tecla('F3')
    await within(screen.getByRole('dialog', { name: 'Formas de pagamento' })).findByRole('option', { name: 'Dinheiro' })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F8' })
    await esperar()
    const ajuste = screen.getByRole('dialog', { name: 'Desconto e acréscimo' })
    fireEvent.change(within(ajuste).getByRole('textbox', { name: 'Desconto' }), { target: { value: '5' } })
    fireEvent.click(within(ajuste).getByRole('button', { name: /Aplicar/ }))
    await esperar()
    const pagamento = screen.getByRole('dialog', { name: 'Formas de pagamento' })
    fireEvent.change(within(pagamento).getByRole('textbox', { name: 'Valor' }), { target: { value: '94,80' } })
    fireEvent.keyDown(within(pagamento).getByRole('textbox', { name: 'Valor' }), { key: 'Enter' })
    await esperar()
    fireEvent.click(within(pagamento).getByRole('button', { name: /Finalizar/ }))
    await esperar(8)
    expect(senha()).toHaveTextContent('Desconto de 6,2% acima do limite sem senha')
    expect(estado.srv.vendas.find((x) => x.id === v1)!.situacao).toBe('aberta')
  })

  it('VE-05 · item com desconto autorizado pelo F10 (8,3% com senha) fecha a venda sem pedir de novo', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await abrirF10('4')
    await digitarPreco('16,50')
    await confirmar()
    await within(senha()).findByText('Carla')
    fireEvent.change(within(senha()).getByLabelText('Senha de Carla'), { target: { value: '1234' } })
    fireEvent.click(within(senha()).getByRole('button', { name: /Autorizar/ }))
    await esperar(10)
    expect(itemDe(v, 4).autorizado).toBe(true)
    await tecla('F3')
    const pagamento = screen.getByRole('dialog', { name: 'Formas de pagamento' })
    await within(pagamento).findByRole('option', { name: 'Dinheiro' })
    expect(within(pagamento).getByLabelText('Total da venda')).toHaveTextContent('R$ 97,00')
    fireEvent.keyDown(within(pagamento).getByRole('textbox', { name: 'Valor' }), { key: 'Enter' }) // lança os 97,00
    await esperar()
    fireEvent.click(within(pagamento).getByRole('button', { name: /Finalizar/ }))
    await esperar(8)
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(estado.srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'finalizada', numero: 1 })
  })

  it('VE-07 · menu F11: "Alterar valor" abre o F10 e "Observação no cupom" abre o F9', async () => {
    vendaDe100()
    montar()
    await esperar()
    await tecla('F11')
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /Alterar valor/ }))
    await esperar()
    expect(janela()).toBeInTheDocument()
    await tecla('Escape')
    await tecla('F11')
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu principal' })).getByRole('menuitem', { name: /Observação no cupom/ }))
    await esperar()
    expect(screen.getByRole('dialog', { name: 'Observação no cupom' })).toBeInTheDocument()
  })
})

describe('D12 · Observação no cupom (F9)', () => {
  beforeEach(() => {
    estado.srv = criarServidorFalso()
    estado.preco = []
    estado.obs = []
    disp.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
    disp.gaveta.mockReset().mockResolvedValue('aberta')
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
  })
  afterEach(() => reiniciarSessaoTeste())

  const obs = () => screen.getByRole('dialog', { name: 'Observação no cupom' })
  const campoObs = () => within(obs()).getByRole('textbox', { name: 'Observação que sai impressa no cupom' })

  it('VE-07 · F9 grava a observação com Enter, avisa, e ela sai impressa no cupom do DAV', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await tecla('F9')
    expect(campoObs()).toHaveFocus()
    expect(campoObs()).toHaveValue('')
    expect(campoObs()).toHaveAttribute('maxlength', '300')
    fireEvent.change(campoObs(), { target: { value: '  Cliente pediu embalagem de presente  ' } })
    expect(within(obs()).getByText(/\/300 · deixe vazio para apagar/)).toBeInTheDocument()
    fireEvent.submit(campoObs().closest('form')!)
    await esperar(8)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(estado.obs).toEqual([{ p_venda_id: v, p_observacao: 'Cliente pediu embalagem de presente' }])
    expect(screen.getByText('Observação gravada no cupom')).toBeInTheDocument()

    // a observação sai no cupom: finaliza e confere o que foi para a impressora
    await tecla('F3')
    const pagamento = screen.getByRole('dialog', { name: 'Formas de pagamento' })
    await within(pagamento).findByRole('option', { name: 'Dinheiro' })
    fireEvent.keyDown(within(pagamento).getByRole('textbox', { name: 'Valor' }), { key: 'Enter' })
    await esperar()
    fireEvent.click(within(pagamento).getByRole('button', { name: /Finalizar/ }))
    // D10: a prévia mostra a observação (é o mesmo documento da impressora) e Enter manda para a impressora
    const bobina = await screen.findByRole('document', { name: 'Cupom DAV' })
    expect(bobina).toHaveTextContent('Obs.: Cliente pediu embalagem de presente')
    await tecla('Enter')
    await waitFor(() => expect(disp.imprimir).toHaveBeenCalledTimes(1))
    expect(JSON.stringify(disp.imprimir.mock.calls[0][0])).toContain('Cliente pediu embalagem de presente')
  })

  it('VE-07 · F9 de novo vem com a observação e selecionada; vazio apaga; Esc volta sem gravar', async () => {
    const v = vendaDe100()
    montar()
    await esperar()
    await tecla('F9')
    fireEvent.change(campoObs(), { target: { value: 'Troca em 7 dias' } })
    fireEvent.submit(campoObs().closest('form')!)
    await esperar(8)
    await tecla('F9')
    expect(campoObs()).toHaveValue('Troca em 7 dias')
    expect([(campoObs() as HTMLInputElement).selectionStart, (campoObs() as HTMLInputElement).selectionEnd]).toEqual([0, 15])
    await tecla('Escape')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(estado.obs).toHaveLength(1) // Esc não gravou nada
    await tecla('F9')
    fireEvent.change(campoObs(), { target: { value: '   ' } })
    fireEvent.submit(campoObs().closest('form')!)
    await esperar(8)
    expect(estado.obs[1]).toEqual({ p_venda_id: v, p_observacao: '' })
    expect(screen.getByText('Observação apagada do cupom')).toBeInTheDocument()
    expect(estado.srv.detalhe(v).observacao).toBeNull()
  })

  it('VE-07 · F9 sem venda aberta avisa e não abre', async () => {
    montar()
    await esperar()
    await tecla('F9')
    expect(screen.queryByRole('dialog', { name: 'Observação no cupom' })).not.toBeInTheDocument()
  })
})

describe('D12 · contas do F10', () => {
  const item = { quantidade: 2, precoTabela: 18, precoAtual: 18 }

  it('VE-07 · 18,00 → 16,50 (2 un.): desconto 1,50 por unidade, 8,33%, 3,00 no item, total 100,00 → 97,00, pede senha com limite de 5%', () => {
    expect(efeitoDoPreco(item, 16.5, 100, 5)).toEqual({ descontoUnidade: 1.5, pct: 8.33, descontoItem: 3, totalDepois: 97, pedeSenha: true })
  })

  it('VE-07 · 5% exatos (limite) não pedem senha; 5,01% pedem', () => {
    expect(efeitoDoPreco({ quantidade: 1, precoTabela: 20, precoAtual: 20 }, 19, 100, 5)).toMatchObject({ pct: 5, pedeSenha: false })
    expect(efeitoDoPreco({ quantidade: 1, precoTabela: 100, precoAtual: 100 }, 94.99, 100, 5)).toMatchObject({ pct: 5.01, pedeSenha: true })
  })

  it('VE-07 · o desconto é contra a tabela, não contra o preço que já está no cupom', () => {
    // tabela 18,00, já baixado para 17,40 (3,3%): ir a 16,50 é 8,3% de tabela, e o total cai só 1,80
    expect(efeitoDoPreco({ quantidade: 2, precoTabela: 18, precoAtual: 17.4 }, 16.5, 98.8, 5)).toMatchObject({ pct: 8.33, totalDepois: 97 })
    // preço acima da tabela: sem desconto, total sobe
    expect(efeitoDoPreco(item, 20, 100, 5)).toMatchObject({ descontoUnidade: 0, pct: 0, descontoItem: 0, totalDepois: 104, pedeSenha: false })
  })

  it('limite do item: o do produto se tiver, senão o da loja, senão 5%', () => {
    expect(limiteDoItem(10, 5)).toBe(10)
    expect(limiteDoItem(0, 7)).toBe(7)
    expect(limiteDoItem(null, null)).toBe(5)
    expect(limiteDoItem(undefined, 0)).toBe(0)
  })

  it('formatos: 8,3%, 5%, número do item', () => {
    expect(textoPct(8.33)).toBe('8,3%')
    expect(textoPct(5)).toBe('5%')
    expect(lerNumeroDoItem(' 004 ')).toBe(4)
    expect(lerNumeroDoItem('0')).toBeNull()
    expect(lerNumeroDoItem('4a')).toBeNull()
    expect(lerNumeroDoItem('')).toBeNull()
  })
})

