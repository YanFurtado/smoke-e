// D18 · Troca (CX-05, P11): itens devolvidos pelo valor pago de fato viram Crédito de troca na venda aberta.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'
import DavsEmitidos from '../D16/Tela'
import type { ItemTrocavel, RegrasTroca } from './banco'
import { JanelaDesfazerTroca } from './JanelaDesfazerTroca'
import { JanelaTroca, type PropsJanelaTroca } from './JanelaTroca'
import { creditoDaTroca, descontoDaVenda, numeroDoTicket, temParcelaEmAberto, ticketDoBanco, ticketNaTela } from './regras'

const m = vi.hoisted(() => ({
  lerRegras: vi.fn(),
  acharDavPorNumero: vi.fn(),
  lerVenda: vi.fn(),
  lerItens: vi.fn(),
  abrirVendaDoTerminal: vi.fn(),
  colocarClienteNaVenda: vi.fn(),
  trocar: vi.fn(),
  trocasAbertasDaVenda: vi.fn(),
  desfazer: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
  listarDavs: vi.fn(),
  lerDetalhe: vi.fn(),
}))
vi.mock('./banco', async (original) => ({
  ...(await original<typeof import('./banco')>()),
  lerRegras: m.lerRegras,
  acharDavPorNumero: m.acharDavPorNumero,
  lerVenda: m.lerVenda,
  lerItens: m.lerItens,
  abrirVendaDoTerminal: m.abrirVendaDoTerminal,
  colocarClienteNaVenda: m.colocarClienteNaVenda,
  trocar: m.trocar,
  trocasAbertasDaVenda: m.trocasAbertasDaVenda,
  desfazer: m.desfazer,
}))
vi.mock('../D16/banco', async (original) => ({ ...(await original<typeof import('../D16/banco')>()), listarDavs: m.listarDavs, lerDetalhe: m.lerDetalhe }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))

const REGRAS: RegrasTroca = { prazoDias: 30, exigeTicket: false, pedeSenha: false, voltaEstoque: true, sobraViraCredito: true }

// DAV 001479 com 5% de desconto: 32 → 30,40 · 18 → 17,10 · 2 × 8 → 7,60 cada (62,70 no total).
const ITENS: ItemTrocavel[] = [
  { itemId: 'i1', produtoId: 'p1', descricao: 'Carvão de coco Zomo 1 kg', vendida: 1, jaDevolvida: 0, disponivel: 1, valorUnitario: 30.4 },
  { itemId: 'i2', produtoId: 'p2', descricao: 'Essência Zomo Love 66 50 g', vendida: 1, jaDevolvida: 0, disponivel: 1, valorUnitario: 17.1 },
  { itemId: 'i3', produtoId: 'p3', descricao: 'OCB King Size Slim Premium', vendida: 2, jaDevolvida: 0, disponivel: 2, valorUnitario: 7.6 },
]

const venda = (mudar: Record<string, unknown> = {}) => ({
  ...detalheExemplo('v-1479'),
  subtotal: 66,
  total: 62.7,
  devolvido_valor: 0,
  data_limite_troca: '2026-12-24',
  ...mudar,
})

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function Janela(props: Partial<PropsJanelaTroca> = {}) {
  return (
    <MemoryRouter initialEntries={['/caixa/troca']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route path="troca" element={<JanelaTroca vendaId="v-1479" aberta aoFechar={() => {}} {...props} />} />
          <Route path="venda" element={<p>Venda em andamento (D04)</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>
  )
}

async function abrir(props: Partial<PropsJanelaTroca> = {}) {
  const r = render(<Janela {...props} />)
  await screen.findByText('Carvão de coco Zomo 1 kg')
  return r
}

const marcar = (nome: string) => fireEvent.click(screen.getByRole('checkbox', { name: nome }))
const confirmar = () => fireEvent.click(screen.getByRole('button', { name: /Confirmar e voltar à venda/ }))

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'venda.troca'] })
  m.lerRegras.mockReset().mockResolvedValue(REGRAS)
  m.acharDavPorNumero.mockReset().mockResolvedValue({ id: 'v-1479', numero: 1479, situacao: 'finalizada' })
  m.lerVenda.mockReset().mockImplementation(async () => venda())
  m.lerItens.mockReset().mockResolvedValue(ITENS)
  m.abrirVendaDoTerminal.mockReset().mockResolvedValue('v-aberta')
  m.colocarClienteNaVenda.mockReset().mockResolvedValue(null)
  m.trocar.mockReset().mockResolvedValue('troca-1')
  m.trocasAbertasDaVenda.mockReset().mockResolvedValue([])
  m.desfazer.mockReset().mockResolvedValue(undefined)
  m.autorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.autorizar.mockReset().mockResolvedValue('token-1')
  m.listarDavs.mockReset().mockResolvedValue([])
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
})
afterEach(() => reiniciarSessaoTeste())

describe('D18 · contas e ticket (regras puras)', () => {
  it('CX-05 · o ticket vale com ou sem T e com ou sem zeros; o banco recebe T + número', () => {
    for (const t of ['T001479', 't1479', '001479', '1479', ' T 1479 ']) expect(numeroDoTicket(t)).toBe(1479)
    for (const t of ['', 'T', 'abc', 'T0', '12a', 'TT1479']) expect(numeroDoTicket(t)).toBeNull()
    expect(ticketDoBanco(1479)).toBe('T1479')
    expect(ticketNaTela(1479)).toBe('T001479')
  })

  it('CX-05 · crédito de troca = quantidade × valor pago de fato, centavo a centavo', () => {
    expect(creditoDaTroca([{ valorUnitario: 30.4, quantidade: 1 }, { valorUnitario: 17.1, quantidade: 1 }])).toBe(47.5)
    expect(creditoDaTroca([{ valorUnitario: 7.6, quantidade: 2 }])).toBe(15.2)
    expect(creditoDaTroca([{ valorUnitario: 0.1, quantidade: 3 }])).toBe(0.3) // sem 0.30000000000000004
    expect(creditoDaTroca([])).toBe(0)
  })

  it('CX-05 · desconto da venda e venda a prazo', () => {
    expect(descontoDaVenda(100, 95)).toBe(5)
    expect(descontoDaVenda(100, 100)).toBe(0)
    expect(descontoDaVenda(0, 0)).toBe(0)
    expect(temParcelaEmAberto([{ situacao: 'aberto' }])).toBe(true)
    expect(temParcelaEmAberto([{ situacao: 'pago' }, { situacao: 'cancelado' }])).toBe(false)
    expect(temParcelaEmAberto([])).toBe(false)
  })
})

describe('D18 · Troca', () => {
  it('CX-05 · mostra a venda, o valor pago de fato de cada item e o crédito que entra na venda aberta', async () => {
    await abrir()
    expect(screen.getByText(/DAV 001479/)).toBeInTheDocument()
    expect(screen.getByText(/Desconto da venda 5% · troca até 24\/12\/2026/)).toBeInTheDocument()
    expect(screen.getByText('1 × 32,00 · pago 30,40')).toBeInTheDocument()
    expect(screen.getByText('2 × 8,00 · pago 7,60')).toBeInTheDocument()
    marcar('Carvão de coco Zomo 1 kg')
    marcar('Essência Zomo Love 66 50 g')
    expect(screen.getByLabelText('Valor do crédito')).toHaveTextContent('47,50')
    expect(screen.getByText('2 de 3')).toBeInTheDocument()
    const painel = screen.getByRole('region', { name: 'Crédito de troca' })
    expect(within(painel).getByText('Frente de loja')).toBeInTheDocument()
    expect(within(painel).getByText('Crédito do cliente')).toBeInTheDocument()
  })

  it('CX-05 · sem item escolhido não confirma', async () => {
    await abrir()
    expect(screen.getByRole('button', { name: /Confirmar e voltar à venda/ })).toBeDisabled()
    marcar('Carvão de coco Zomo 1 kg')
    expect(screen.getByRole('button', { name: /Confirmar e voltar à venda/ })).toBeEnabled()
    marcar('Carvão de coco Zomo 1 kg')
    expect(screen.getByRole('button', { name: /Confirmar e voltar à venda/ })).toBeDisabled()
  })

  it('CX-05 · pelo menu dos DAVs emitidos: usa a venda vazia do terminal, registra só os devolvidos e volta à venda', async () => {
    const aoTrocar = vi.fn()
    const aoConcluir = vi.fn()
    await abrir({ aoTrocar, aoConcluir })
    marcar('Carvão de coco Zomo 1 kg')
    marcar('Essência Zomo Love 66 50 g')
    confirmar()
    await waitFor(() => expect(m.trocar).toHaveBeenCalled())
    expect(m.abrirVendaDoTerminal).toHaveBeenCalledWith(TERMINAL_01.id)
    expect(m.trocar).toHaveBeenCalledWith({
      origemId: 'v-1479',
      destinoId: 'v-aberta',
      itens: [
        { itemId: 'i1', quantidade: 1 },
        { itemId: 'i2', quantidade: 1 },
      ],
      ticket: undefined,
      token: null,
    })
    expect(aoTrocar).toHaveBeenCalledWith({ trocaId: 'troca-1', valor: 47.5, vendaDestinoId: 'v-aberta', vendaOrigemNumero: 1479 })
    expect(String(aoConcluir.mock.calls[0][0]).replace(/\u00a0/g, ' ')).toBe('Troca registrada: crédito de R$ 47,50 na venda aberta')
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/venda'))
  })

  it('CX-05 · pela venda (menu principal): o crédito entra na venda aberta da tela, sem abrir outra nem sair dela', async () => {
    m.lerVenda.mockImplementation(async (id: string) => (id === 'v-atual' ? ({ ...venda(), id: 'v-atual', cliente: { id: 'c-9', nome: 'Mariana', telefone: null, documento: null } } as never) : venda()))
    const aoTrocar = vi.fn()
    await abrir({ vendaDestinoId: 'v-atual', aoTrocar })
    marcar('Essência Zomo Love 66 50 g')
    confirmar()
    await waitFor(() => expect(aoTrocar).toHaveBeenCalled())
    expect(m.abrirVendaDoTerminal).not.toHaveBeenCalled()
    expect(m.trocar.mock.calls[0][0]).toMatchObject({ origemId: 'v-1479', destinoId: 'v-atual' })
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/troca')
  })

  it('CX-05 · item com mais de uma unidade: escolhe a quantidade devolvida', async () => {
    await abrir()
    marcar('OCB King Size Slim Premium')
    expect(screen.getByLabelText('Valor do crédito')).toHaveTextContent('15,20')
    fireEvent.click(screen.getByRole('button', { name: 'Menos uma unidade de OCB King Size Slim Premium' }))
    expect(screen.getByLabelText('Valor do crédito')).toHaveTextContent('7,60')
    confirmar()
    await waitFor(() => expect(m.trocar).toHaveBeenCalled())
    expect(m.trocar.mock.calls[0][0].itens).toEqual([{ itemId: 'i3', quantidade: 1 }])
  })

  it('CX-05 · item já trocado ou devolvido fica apagado', async () => {
    m.lerItens.mockResolvedValue([{ ...ITENS[0], jaDevolvida: 1, disponivel: 0 }, ITENS[1], ITENS[2]])
    await abrir()
    expect(screen.getByRole('checkbox', { name: 'Carvão de coco Zomo 1 kg' })).toBeDisabled()
    expect(screen.getByText('já trocado ou devolvido')).toBeInTheDocument()
  })

  it('CX-05 · exigir ticket: sem ticket não vai ao banco; T001479 (com zeros) vai como T1479', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, exigeTicket: true })
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    confirmar()
    expect(await screen.findByText('Informe o número do ticket de troca desta venda')).toBeInTheDocument()
    expect(m.trocar).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Ticket (obrigatório)'), { target: { value: 't001479' } })
    confirmar()
    await waitFor(() => expect(m.trocar).toHaveBeenCalled())
    expect(m.trocar.mock.calls[0][0].ticket).toBe('T1479')
  })

  it('CX-05 · ticket de outra venda é recusado antes de ir ao banco', async () => {
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    fireEvent.change(screen.getByLabelText('Ticket'), { target: { value: 'T001480' } })
    confirmar()
    expect(await screen.findByText('Este ticket é de outra venda')).toBeInTheDocument()
    expect(m.trocar).not.toHaveBeenCalled()
  })

  it('CX-05 · o banco recusa o ticket: a mensagem aparece no campo', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, exigeTicket: true })
    m.trocar.mockRejectedValue(new ErroRpc('ticket_invalido', 'Informe o número do ticket de troca desta venda'))
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    fireEvent.change(screen.getByLabelText('Ticket (obrigatório)'), { target: { value: 'T1479' } })
    confirmar()
    expect(await screen.findByText('Informe o número do ticket de troca desta venda')).toBeInTheDocument()
  })

  it('CX-05 · fora do prazo: o banco pede a senha do supervisor e a troca sai com o token', async () => {
    m.trocar.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.troca_fora_prazo'))
    const aoTrocar = vi.fn()
    await abrir({ aoTrocar })
    marcar('Carvão de coco Zomo 1 kg')
    confirmar()
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(s).getByText('Fora do prazo de troca')).toBeInTheDocument()
    await waitFor(() => expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.troca_fora_prazo' }))
    await waitFor(() => expect(within(s).getByLabelText('Quem autoriza')).toHaveValue('u-carla'))
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'abc123' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(aoTrocar).toHaveBeenCalled())
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.troca_fora_prazo', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Troca fora do prazo (DAV 001479)' })
    expect(m.trocar).toHaveBeenCalledTimes(2)
    expect(m.trocar.mock.calls[1][0].token).toBe('token-1')
    // a venda aberta é a mesma nas duas tentativas (não abre outra)
    expect(m.abrirVendaDoTerminal).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · senha ligada em Configurações: pede a senha da troca; senha errada não troca', async () => {
    m.trocar.mockRejectedValue(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.devolucao_autorizar'))
    m.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    confirmar()
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(within(s).getByText('Esta troca pede senha')).toBeInTheDocument()
    await waitFor(() => expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.devolucao_autorizar' }))
    await waitFor(() => expect(within(s).getByLabelText('Quem autoriza')).toHaveValue('u-carla'))
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'errada' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await within(s).findByText('Senha incorreta')).toBeInTheDocument()
    expect(m.trocar).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · venda a prazo: aviso para usar a Devolução e botão travado', async () => {
    m.lerVenda.mockResolvedValue(venda({ titulos: [{ id: 't1', parcela: 1, total_parcelas: 1, vencimento: '2026-12-10', valor: 62.7, principal_aberto: 62.7, situacao: 'aberto' }] }))
    await abrir()
    expect(screen.getByText('Venda a prazo')).toBeInTheDocument()
    marcar('Carvão de coco Zomo 1 kg')
    expect(screen.getByRole('button', { name: /Confirmar e voltar à venda/ })).toBeDisabled()
  })

  it('CX-05 · a recusa "troca de venda a prazo" do banco vira texto claro', async () => {
    m.trocar.mockRejectedValue(new ErroRpc('nao_implementado', 'nao_implementado: troca de venda a prazo (abater parcelas). Use a devolução.'))
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    confirmar()
    expect(await screen.findByText('Troca de venda a prazo ainda não está pronta. Use a Devolução')).toBeInTheDocument()
  })

  it('CX-05 · caixa fechado e outras recusas do banco aparecem na janela', async () => {
    m.trocar.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    await abrir()
    marcar('Carvão de coco Zomo 1 kg')
    confirmar()
    expect(await screen.findByText('Caixa fechado')).toBeInTheDocument()
  })

  it('CX-05 · venda sem cliente: avisa que a sobra só vira crédito com cliente e oferece o F1', async () => {
    m.lerVenda.mockResolvedValue(venda({ cliente: null, cliente_id: null }))
    await abrir()
    expect(screen.getByText('Venda sem cliente')).toBeInTheDocument()
    expect(screen.getByText('A sobra da troca só vira crédito com o cliente identificado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Identificar cliente/ })).toBeInTheDocument()
  })

  it('CX-05 · com cliente na venda, ou com a sobra desligada em Configurações, não avisa', async () => {
    const { unmount } = await abrir()
    expect(screen.queryByText('Venda sem cliente')).not.toBeInTheDocument()
    unmount()
    m.lerVenda.mockResolvedValue(venda({ cliente: null, cliente_id: null }))
    m.lerRegras.mockResolvedValue({ ...REGRAS, sobraViraCredito: false })
    await abrir()
    expect(screen.queryByText('Venda sem cliente')).not.toBeInTheDocument()
    expect(screen.queryByText('Sobra sem produto novo')).not.toBeInTheDocument()
  })

  it('CX-05 · regra "não volta ao estoque" aparece no painel', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, voltaEstoque: false })
    await abrir()
    expect(within(screen.getByRole('region', { name: 'Crédito de troca' })).getByText('Não volta ao estoque')).toBeInTheDocument()
  })
})

describe('D18 · achar a venda pelo ticket (menu principal)', () => {
  async function semVenda() {
    render(<Janela vendaId={undefined} />)
    return await screen.findByLabelText('Ticket')
  }

  it('CX-05 · digita o ticket e Enter: acha o DAV e mostra os itens', async () => {
    const campo = await semVenda()
    fireEvent.change(campo, { target: { value: 't001479' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    await screen.findByText('Carvão de coco Zomo 1 kg')
    expect(m.acharDavPorNumero).toHaveBeenCalledWith('loja-pnz', 1479)
    expect(screen.getByLabelText('Ticket')).toHaveValue('T001479')
  })

  it('CX-05 · ticket que não existe, DAV cancelado e texto sem número', async () => {
    const campo = await semVenda()
    m.acharDavPorNumero.mockResolvedValueOnce(null)
    fireEvent.change(campo, { target: { value: 'T009999' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    expect(await screen.findByText('Ticket não encontrado')).toBeInTheDocument()
    m.acharDavPorNumero.mockResolvedValueOnce({ id: 'v-1484', numero: 1484, situacao: 'cancelada' })
    fireEvent.change(campo, { target: { value: 'T001484' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    expect(await screen.findByText('Este DAV foi cancelado: não pode ser trocado')).toBeInTheDocument()
    fireEvent.change(campo, { target: { value: 'abc' } })
    fireEvent.submit(campo.closest('form') as HTMLFormElement)
    expect(await screen.findByText('Informe o ticket: T + número da venda')).toBeInTheDocument()
    expect(m.lerItens).not.toHaveBeenCalled()
  })
})

describe('D18 · desfazer a troca (F6 sem produto novo)', () => {
  it('CX-05 · Sim desfaz a troca aberta da venda: produtos saem do estoque de novo e o crédito some', async () => {
    m.trocasAbertasDaVenda.mockResolvedValue([{ id: 'troca-1', numero: 12, valorCredito: 47.5 }])
    const aoConcluir = vi.fn()
    const aoFechar = vi.fn()
    render(
      <MemoryRouter>
        <Routes>
          <Route path="*" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
            <Route path="*" element={<JanelaDesfazerTroca aberta vendaId="v-atual" aoFechar={aoFechar} aoConcluir={aoConcluir} />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    const sn = await screen.findByRole('dialog', { name: 'Desfazer a troca' })
    expect(within(sn).getByText('Desfazer a troca?')).toBeInTheDocument()
    expect(within(sn).getByText(/crédito de troca de R\$ 47,50 sai da venda/)).toBeInTheDocument()
    fireEvent.click(within(sn).getByRole('button', { name: /Desfazer troca/ }))
    await waitFor(() => expect(aoConcluir).toHaveBeenCalled())
    expect(m.trocasAbertasDaVenda).toHaveBeenCalledWith('v-atual')
    expect(m.desfazer).toHaveBeenCalledWith('troca-1')
    expect(aoFechar).toHaveBeenCalled()
  })

  it('CX-05 · Não deixa a venda como está; falha do banco aparece e a janela continua', async () => {
    m.trocasAbertasDaVenda.mockResolvedValue([{ id: 'troca-1', numero: 12, valorCredito: 47.5 }])
    m.desfazer.mockRejectedValue(new ErroRpc('troca_inexistente', 'Troca não encontrada ou já usada'))
    const aoFechar = vi.fn()
    render(
      <MemoryRouter>
        <Routes>
          <Route path="*" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
            <Route path="*" element={<JanelaDesfazerTroca aberta vendaId="v-atual" aoFechar={aoFechar} />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    const sn = await screen.findByRole('dialog', { name: 'Desfazer a troca' })
    fireEvent.click(within(sn).getByRole('button', { name: /Desfazer troca/ }))
    expect(await within(sn).findByText('Troca não encontrada ou já usada')).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    fireEvent.click(within(sn).getByRole('button', { name: /Não/ }))
    expect(aoFechar).toHaveBeenCalled()
  })
})

describe('D18 · ligação com o D16 (menu ⋯)', () => {
  it('CX-05 · "Troca" do menu abre esta janela para DAV finalizado e fica apagada no cancelado', async () => {
    m.listarDavs.mockResolvedValue(
      LISTA.map((l) => ({ id: l.id, numero: l.numero, finalizadaEm: l.finalizada_em, cliente: l.cliente, pagamento: l.pagamento, vendedor: l.vendedor, desconto: l.desconto, total: l.total, situacao: l.situacao, devolvido: l.devolvido, terminal: l.terminal })),
    )
    render(
      <MemoryRouter initialEntries={['/caixa/davs']}>
        <Routes>
          <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
            <Route path="davs" element={<DavsEmitidos />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('001484')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001484' }))
    expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Troca' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001479' }))
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Troca' }))
    expect(await screen.findByRole('dialog', { name: 'Troca' })).toBeInTheDocument()
    expect(m.lerItens).toHaveBeenCalledWith('v-1479')
  })
})
