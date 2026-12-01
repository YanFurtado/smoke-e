// D19 · Devolução (CX-05, P10): itens pelo valor pago de fato; venda a prazo abate a parcela em aberto mais nova.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'
import DavsEmitidos from '../D16/Tela'
import { argsDaDevolucao, IDEMPOTENCIA_NO_BANCO, REEMBOLSO_ESPERADO_NO_BANCO, type DevolucaoGravada, type ItemTrocavel, type RegrasDevolucao } from './banco'
import { JanelaDevolucao, type PropsJanelaDevolucao } from './JanelaDevolucao'
import { abatimentoDasParcelas, acaoDaSenha, devolucaoGravada, foraDoPrazo, mesmoAbatimento, opcoesDeReembolso, type Parcela } from './regras'

const m = vi.hoisted(() => ({
  lerRegras: vi.fn(),
  acharDavPorNumero: vi.fn(),
  lerVenda: vi.fn(),
  lerItens: vi.fn(),
  devolver: vi.fn(),
  lerDevolucoesDaVenda: vi.fn(),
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
  devolver: m.devolver,
  lerDevolucoesDaVenda: m.lerDevolucoesDaVenda,
}))
vi.mock('../D16/banco', async (original) => ({ ...(await original<typeof import('../D16/banco')>()), listarDavs: m.listarDavs, lerDetalhe: m.lerDetalhe }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))

const REGRAS: RegrasDevolucao = { prazoDias: 30, pedeSenha: false, voltaEstoque: true, formaReembolso: 'escolher' }

const gravada = (valorTotal: number, abatido: number, reembolsado: number, id = 'dev-1'): DevolucaoGravada => ({ id, numero: 7, valorTotal, abatido, reembolsado })
/** A primeira leitura (retrato de antes) vem vazia; as seguintes trazem o que o banco gravou. */
const bancoGrava = (g: DevolucaoGravada) => m.lerDevolucoesDaVenda.mockReset().mockResolvedValueOnce([]).mockResolvedValue([g])

// DAV 001455 a prazo em 2x de 162,00 (subtotal 334,00, desconto 10,00, pago 324,00).
const PARCELAS: Parcela[] = [
  { parcela: 1, total_parcelas: 2, vencimento: '2026-12-18', principal_aberto: 162, situacao: 'aberto' },
  { parcela: 2, total_parcelas: 2, vencimento: '2027-01-18', principal_aberto: 162, situacao: 'aberto' },
]
const ITENS_PRAZO: ItemTrocavel[] = [
  { itemId: 'i1', produtoId: 'p1', descricao: 'Isqueiro Zippo Classic Brushed Chrome', vendida: 1, jaDevolvida: 0, disponivel: 1, valorUnitario: 280.35 },
  { itemId: 'i2', produtoId: 'p2', descricao: 'Dichavador metal 4 partes 50 mm', vendida: 1, jaDevolvida: 0, disponivel: 1, valorUnitario: 43.65 },
]
const vendaPrazo = (mudar: Record<string, unknown> = {}) => ({
  ...detalheExemplo('v-1481'),
  id: 'v-1455',
  numero: 1455,
  subtotal: 334,
  desconto_valor: 10,
  total: 324,
  data_limite_troca: '2026-12-24',
  pagamentos: [{ id: 'pg1', forma_id: 'f-prazo', forma: 'PRAZO', tipo: 'prazo', valor: 324, parcelas: 2, ativo: true }],
  titulos: PARCELAS.map((p, i) => ({ id: `t${i}`, vencimento: p.vencimento, parcela: p.parcela, total_parcelas: 2, valor: 162, principal_aberto: p.principal_aberto, situacao: p.situacao })),
  itens: [
    { id: 'i1', produto_id: 'p1', codigo: 1, descricao: 'Isqueiro Zippo Classic Brushed Chrome', unidade: 'UN', quantidade: 1, preco_tabela: 289, preco_unitario: 289, total: 289, cancelado: false, criado_em: AGORA },
    { id: 'i2', produto_id: 'p2', codigo: 2, descricao: 'Dichavador metal 4 partes 50 mm', unidade: 'UN', quantidade: 1, preco_tabela: 45, preco_unitario: 45, total: 45, cancelado: false, criado_em: AGORA },
  ],
  ...mudar,
})

// DAV 001470 pago no Pix, sem cliente: 2 × 5,00 (pago 4,75) e 1 × 8,00 (pago 7,60).
const ITENS_PIX: ItemTrocavel[] = [
  { itemId: 'p1', produtoId: 'x1', descricao: 'Seda Zomo King Size Rosa', vendida: 2, jaDevolvida: 0, disponivel: 2, valorUnitario: 4.75 },
  { itemId: 'p2', produtoId: 'x2', descricao: 'OCB King Size Slim Premium', vendida: 1, jaDevolvida: 0, disponivel: 1, valorUnitario: 7.6 },
]
const vendaPix = (mudar: Record<string, unknown> = {}) => ({
  ...detalheExemplo('v-1470'),
  id: 'v-1470',
  numero: 1470,
  subtotal: 18,
  desconto_valor: 0,
  total: 17.1,
  data_limite_troca: '2026-12-24',
  cliente: null,
  cliente_id: null,
  pagamentos: [{ id: 'pg1', forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', valor: 17.1, parcelas: 1, ativo: true }],
  titulos: [],
  itens: [
    { id: 'p1', produto_id: 'x1', codigo: 1, descricao: 'Seda Zomo King Size Rosa', unidade: 'UN', quantidade: 2, preco_tabela: 5, preco_unitario: 5, total: 10, cancelado: false, criado_em: AGORA },
    { id: 'p2', produto_id: 'x2', codigo: 2, descricao: 'OCB King Size Slim Premium', unidade: 'UN', quantidade: 1, preco_tabela: 8, preco_unitario: 8, total: 8, cancelado: false, criado_em: AGORA },
  ],
  ...mudar,
})

function Janela(props: Partial<PropsJanelaDevolucao> = {}) {
  return (
    <MemoryRouter initialEntries={['/caixa/devolucao']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route path="devolucao" element={<JanelaDevolucao vendaId="v-1455" aberta aoFechar={() => {}} {...props} />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

async function abrir(props: Partial<PropsJanelaDevolucao> = {}) {
  const r = render(<Janela {...props} />)
  await screen.findByRole('dialog', { name: 'Devolução' })
  await screen.findAllByRole('checkbox')
  return r
}

const marcar = (nome: string) => fireEvent.click(screen.getByRole('checkbox', { name: nome }))
const confirmar = () => fireEvent.click(screen.getByRole('button', { name: /Confirmar devolução/ }))
const comoPix = () => {
  m.lerVenda.mockImplementation(async () => vendaPix())
  m.lerItens.mockResolvedValue(ITENS_PIX)
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas', 'venda.devolucao'] })
  m.lerRegras.mockReset().mockResolvedValue(REGRAS)
  m.acharDavPorNumero.mockReset().mockResolvedValue({ id: 'v-1455', numero: 1455, situacao: 'finalizada' })
  m.lerVenda.mockReset().mockImplementation(async () => vendaPrazo())
  m.lerItens.mockReset().mockResolvedValue(ITENS_PRAZO)
  m.devolver.mockReset().mockResolvedValue('dev-1')
  bancoGrava(gravada(43.65, 43.65, 0))
  m.autorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.autorizar.mockReset().mockResolvedValue('token-1')
  m.listarDavs.mockReset().mockResolvedValue([])
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
})
afterEach(() => reiniciarSessaoTeste())

describe('D19 · P10 · abatimento das parcelas (regras puras)', () => {
  it('P10 · abate a parcela em aberto mais nova: 43,65 sai da 2/2 e nada volta ao cliente', () => {
    const r = abatimentoDasParcelas(PARCELAS, 43.65)
    expect(r.abatido).toBe(43.65)
    expect(r.volta).toBe(0)
    expect(r.linhas).toEqual([
      { parcela: 1, totalParcelas: 2, vencimento: '2026-12-18', emAberto: 162, depois: 162 },
      { parcela: 2, totalParcelas: 2, vencimento: '2027-01-18', emAberto: 162, depois: 118.35 },
    ])
  })

  it('P10 · passou do saldo da mais nova: continua na anterior, sempre da mais nova para a mais velha', () => {
    const r = abatimentoDasParcelas(PARCELAS, 200)
    expect(r.linhas.map((l) => l.depois)).toEqual([124, 0])
    expect(r.abatido).toBe(200)
    expect(r.volta).toBe(0)
  })

  it('P10 · só o que passa do saldo em aberto volta pela forma escolhida', () => {
    const r = abatimentoDasParcelas(PARCELAS, 400)
    expect(r.linhas.map((l) => l.depois)).toEqual([0, 0])
    expect(r.abatido).toBe(324)
    expect(r.volta).toBe(76)
  })

  it('P10 · parcela já paga ou cancelada não entra; sem parcela em aberto tudo volta ao cliente', () => {
    const r = abatimentoDasParcelas([{ ...PARCELAS[0], situacao: 'quitado' }, { ...PARCELAS[1], principal_aberto: 50 }], 80)
    expect(r.linhas).toHaveLength(1)
    expect(r.abatido).toBe(50)
    expect(r.volta).toBe(30)
    expect(abatimentoDasParcelas([], 25)).toEqual({ linhas: [], abatido: 0, volta: 25 })
  })

  it('P10 · mesmo vencimento: a parcela de número maior primeiro; centavos sem erro de ponto flutuante', () => {
    const t: Parcela[] = [
      { parcela: 1, total_parcelas: 2, vencimento: '2026-12-18', principal_aberto: 10, situacao: 'aberto' },
      { parcela: 2, total_parcelas: 2, vencimento: '2026-12-18', principal_aberto: 10, situacao: 'aberto' },
    ]
    expect(abatimentoDasParcelas(t, 0.3).linhas.map((l) => l.depois)).toEqual([10, 9.7])
    expect(abatimentoDasParcelas(t, 0.1 + 0.2).abatido).toBe(0.3)
  })

  it('CX-05 · formas de reembolso: dinheiro, as formas em que a venda foi paga e crédito do cliente', () => {
    const o = opcoesDeReembolso([
      { forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', ativo: true },
      { forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', ativo: true },
      { forma_id: 'f-din', forma: 'Dinheiro', tipo: 'dinheiro', ativo: true },
      { forma_id: 'f-pz', forma: 'PRAZO', tipo: 'prazo', ativo: true },
      { forma_id: 'f-cc', forma: 'Crédito do cliente', tipo: 'credito_cliente', ativo: true },
      { forma_id: 'f-deb', forma: 'Débito', tipo: 'debito', ativo: false },
    ])
    expect(o.map((x) => [x.id, x.forma, x.formaId])).toEqual([
      ['dinheiro', 'dinheiro', undefined],
      ['forma:f-pix', 'forma', 'f-pix'],
      ['credito_cliente', 'credito_cliente', undefined],
    ])
  })

  it('CX-05 · prazo vencido pede a senha fora do prazo; senha ligada pede a da devolução', () => {
    expect(foraDoPrazo('2026-11-25', '2026-11-24')).toBe(true)
    expect(foraDoPrazo('2026-11-24', '2026-11-24')).toBe(false)
    expect(foraDoPrazo(null, '2026-11-24')).toBe(false)
    expect(acaoDaSenha(true, false)).toBe('venda.troca_fora_prazo')
    expect(acaoDaSenha(true, true)).toBe('venda.troca_fora_prazo')
    expect(acaoDaSenha(false, true)).toBe('venda.devolucao_autorizar')
    expect(acaoDaSenha(false, false)).toBeUndefined()
  })
})

describe('D19 · Devolução de venda a prazo (P10)', () => {
  it('P10 · mostra a venda, as parcelas e quanto abate: valor 43,65, abatido −43,65, volta ao cliente 0,00', async () => {
    await abrir()
    expect(screen.getByText(/DAV 001455/)).toBeInTheDocument()
    expect(screen.getByText(/PRAZO em 2x · subtotal 334,00 · desconto 10,00 · pago 324,00/)).toBeInTheDocument()
    expect(screen.getByText('1 × 45,00 · pago 43,65')).toBeInTheDocument()
    expect(screen.getByText('Venda a prazo: abate das parcelas em aberto')).toBeInTheDocument()
    marcar('Dichavador metal 4 partes 50 mm')
    const painel = screen.getByRole('region', { name: 'Reembolso' })
    const tabela = within(painel).getByRole('table', { name: 'Parcelas em aberto' })
    const linhas = within(tabela).getAllByRole('row')
    expect(within(linhas[1]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1/2', '18/12/2026', '162,00', '162,00'])
    expect(within(linhas[2]).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2/2', '18/01/2027', '162,00', '118,35'])
    expect(within(painel).getByText('Valor da devolução').nextSibling).toHaveTextContent('43,65')
    expect(within(painel).getByText('Abatido das parcelas').nextSibling).toHaveTextContent('-43,65')
    expect(within(painel).getByText('Volta ao cliente').nextSibling).toHaveTextContent('0,00')
    for (const r of within(painel).getAllByRole('radio')) expect(r).toBeDisabled()
  })

  it('P10 · confirma: o banco recebe só os itens, o terminal e nenhum dinheiro de volta; o aviso conta o abatimento', async () => {
    const aoConcluir = vi.fn()
    const aoDevolver = vi.fn()
    await abrir({ aoConcluir, aoDevolver })
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver).toHaveBeenCalledWith({
      vendaId: 'v-1455',
      itens: [{ itemId: 'i2', quantidade: 1 }],
      forma: 'dinheiro',
      formaId: undefined,
      clienteId: undefined,
      terminalId: TERMINAL_01.id,
      token: null,
      uuidLocal: expect.any(String),
      reembolsoEsperado: 0,
    })
    expect(aoDevolver).toHaveBeenCalledWith({ devolucaoId: 'dev-1', valor: 43.65, abatido: 43.65, volta: 0 })
    expect(String(aoConcluir.mock.calls[0][0]).replace(/ /g, ' ')).toBe('Devolução registrada: R$ 43,65 · R$ 43,65 abatidos das parcelas')
  })

  it('P10 · devolve o item inteiro maior que a parcela mais nova: abate duas parcelas e o que passa volta pela forma escolhida', async () => {
    await abrir()
    marcar('Isqueiro Zippo Classic Brushed Chrome')
    marcar('Dichavador metal 4 partes 50 mm') // 324,00: quita as duas parcelas
    const painel = screen.getByRole('region', { name: 'Reembolso' })
    expect(within(painel).getByText('Volta ao cliente').nextSibling).toHaveTextContent('0,00')
    expect(within(painel).getByText('Abatido das parcelas').nextSibling).toHaveTextContent('-324,00')
  })
})

describe('D19 · Devolução com reembolso', () => {
  it('CX-05 · sem escolher a forma não vai ao banco; Pix volta pela forma do pagamento', async () => {
    comoPix()
    await abrir({ vendaId: 'v-1470' })
    marcar('Seda Zomo King Size Rosa') // 2 × 4,75
    const painel = screen.getByRole('region', { name: 'Reembolso' })
    expect(within(painel).getByText('Volta ao cliente').nextSibling).toHaveTextContent('9,50')
    confirmar()
    expect(await screen.findByText('Escolha a forma de reembolso')).toBeInTheDocument()
    expect(m.devolver).not.toHaveBeenCalled()
    fireEvent.click(within(painel).getByRole('radio', { name: 'Pix' }))
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0]).toMatchObject({ vendaId: 'v-1470', itens: [{ itemId: 'p1', quantidade: 2 }], forma: 'forma', formaId: 'f-pix' })
  })

  it('CX-05 · dinheiro: o banco recebe forma dinheiro e o aviso diz quanto voltou', async () => {
    comoPix()
    bancoGrava(gravada(7.6, 0, 7.6))
    const aoConcluir = vi.fn()
    await abrir({ vendaId: 'v-1470', aoConcluir })
    marcar('OCB King Size Slim Premium')
    fireEvent.click(within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('radio', { name: 'Dinheiro' }))
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0]).toMatchObject({ forma: 'dinheiro', formaId: undefined })
    expect(String(aoConcluir.mock.calls[0][0]).replace(/ /g, ' ')).toBe('Devolução registrada: R$ 7,60 · R$ 7,60 em Dinheiro')
  })

  it('CX-05 · item com mais de uma unidade: escolhe quantas voltam', async () => {
    comoPix()
    await abrir({ vendaId: 'v-1470' })
    marcar('Seda Zomo King Size Rosa')
    fireEvent.click(screen.getByRole('button', { name: 'Menos uma unidade de Seda Zomo King Size Rosa' }))
    expect(within(screen.getByRole('region', { name: 'Reembolso' })).getByText('Valor da devolução').nextSibling).toHaveTextContent('4,75')
  })

  it('CX-05 · crédito do cliente de venda sem cliente pede um cliente cadastrado', async () => {
    comoPix()
    await abrir({ vendaId: 'v-1470' })
    marcar('Seda Zomo King Size Rosa')
    fireEvent.click(within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('radio', { name: 'Crédito do cliente' }))
    expect(screen.getByText('Cliente para o crédito')).toBeInTheDocument()
    confirmar()
    expect(await screen.findByText('Informe um cliente cadastrado')).toBeInTheDocument()
    expect(m.devolver).not.toHaveBeenCalled()
  })

  it('CX-05 · crédito do cliente de venda com cliente vai para ele, sem pedir outro', async () => {
    m.lerVenda.mockImplementation(async () => vendaPix({ cliente: { id: 'c-9', nome: 'Mariana Albuquerque', telefone: null, documento: null }, cliente_id: 'c-9' }))
    m.lerItens.mockResolvedValue(ITENS_PIX)
    await abrir({ vendaId: 'v-1470' })
    marcar('OCB King Size Slim Premium')
    fireEvent.click(within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('radio', { name: 'Crédito do cliente' }))
    expect(screen.getByText('Crédito para')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Reembolso' })).getByText('Mariana Albuquerque')).toBeInTheDocument()
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0]).toMatchObject({ forma: 'credito_cliente', clienteId: undefined })
  })

  it('CX-05 · sem item escolhido não confirma', async () => {
    await abrir()
    expect(screen.getByRole('button', { name: /Confirmar devolução/ })).toBeDisabled()
  })

  it('CX-05 · item já devolvido fica apagado (venda que já teve devolução continua devolvendo o resto)', async () => {
    m.lerItens.mockResolvedValue([{ ...ITENS_PRAZO[0], jaDevolvida: 1, disponivel: 0 }, ITENS_PRAZO[1]])
    await abrir()
    expect(screen.getByRole('checkbox', { name: 'Isqueiro Zippo Classic Brushed Chrome' })).toBeDisabled()
  })

  it('CX-05 · recusa do banco (caixa fechado) aparece na janela', async () => {
    m.devolver.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('Caixa fechado')).toBeInTheDocument()
  })
})

describe('D19 · senha do supervisor', () => {
  it('CX-05 · senha ligada em Configurações: o campo aparece antes de confirmar e a devolução sai com o token', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, pedeSenha: true })
    await abrir()
    const sec = await screen.findByRole('group', { name: 'Senha do supervisor' })
    await waitFor(() => expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.devolucao_autorizar' }))
    await waitFor(() => expect(within(sec).getByLabelText('Quem autoriza')).toHaveValue('u-carla'))
    marcar('Dichavador metal 4 partes 50 mm')
    fireEvent.change(within(sec).getByLabelText('Senha'), { target: { value: 'abc123' } })
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.devolucao_autorizar', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Devolução do DAV 001455' })
    expect(m.devolver.mock.calls[0][0].token).toBe('token-1')
  })

  it('CX-05 · senha errada ou em branco não devolve', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, pedeSenha: true })
    m.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    await abrir()
    const sec = await screen.findByRole('group', { name: 'Senha do supervisor' })
    await waitFor(() => expect(within(sec).getByLabelText('Quem autoriza')).toHaveValue('u-carla'))
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await within(sec).findByText('Informe a senha')).toBeInTheDocument()
    fireEvent.change(within(sec).getByLabelText('Senha'), { target: { value: 'errada' } })
    confirmar()
    expect(await within(sec).findByText('Senha incorreta')).toBeInTheDocument()
    expect(m.devolver).not.toHaveBeenCalled()
  })

  it('CX-05 · fora do prazo: avisa, pede a senha do supervisor da troca fora do prazo', async () => {
    m.lerVenda.mockImplementation(async () => vendaPrazo({ data_limite_troca: '2026-11-20' }))
    await abrir()
    expect(await screen.findByText('Fora do prazo de devolução')).toBeInTheDocument()
    expect(screen.getByText('O prazo terminou em 20/11/2026: só o supervisor libera.')).toBeInTheDocument()
    await waitFor(() => expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.troca_fora_prazo' }))
    const sec = await screen.findByRole('group', { name: 'Senha do supervisor' })
    await waitFor(() => expect(within(sec).getByLabelText('Quem autoriza')).toHaveValue('u-carla'))
    marcar('Dichavador metal 4 partes 50 mm')
    fireEvent.change(within(sec).getByLabelText('Senha'), { target: { value: 'abc123' } })
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'venda.troca_fora_prazo', p_motivo: 'Devolução fora do prazo (DAV 001455)' }))
  })

  it('CX-05 · dentro do prazo e sem senha ligada, o campo não aparece', async () => {
    await abrir()
    expect(screen.queryByRole('group', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(m.autorizadores).not.toHaveBeenCalled()
  })

  it('CX-05 · o banco pede a senha que a tela não previu: o campo aparece com a chave que ele mandou', async () => {
    m.devolver.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Esta função pede a senha do supervisor', 'venda.devolucao_autorizar'))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('Esta devolução pede a senha do supervisor')).toBeInTheDocument()
    expect(await screen.findByRole('group', { name: 'Senha do supervisor' })).toBeInTheDocument()
    await waitFor(() => expect(m.autorizadores).toHaveBeenCalledWith({ p_acao: 'venda.devolucao_autorizar' }))
    expect(m.devolver).toHaveBeenCalledTimes(1)
  })
})

describe('D19 · achar a venda de origem (menu principal)', () => {
  it('CX-05 · digita o número do DAV e Enter: acha e mostra os itens; não acha, cancelado e texto sem número', async () => {
    render(<Janela vendaId={undefined} />)
    const campo = await screen.findByLabelText('Venda de origem')
    const enviar = () => fireEvent.submit(campo.closest('form') as HTMLFormElement)
    fireEvent.change(campo, { target: { value: '001455' } })
    enviar()
    await screen.findByText('Dichavador metal 4 partes 50 mm')
    expect(m.acharDavPorNumero).toHaveBeenCalledWith('loja-pnz', 1455)
    expect(campo).toHaveValue('001455')
  })

  it('CX-05 · DAV que não existe, DAV cancelado e texto sem número', async () => {
    render(<Janela vendaId={undefined} />)
    const campo = await screen.findByLabelText('Venda de origem')
    const enviar = () => fireEvent.submit(campo.closest('form') as HTMLFormElement)
    m.acharDavPorNumero.mockResolvedValueOnce(null)
    fireEvent.change(campo, { target: { value: '009999' } })
    enviar()
    expect(await screen.findByText('DAV não encontrado')).toBeInTheDocument()
    m.acharDavPorNumero.mockResolvedValueOnce({ id: 'v-1484', numero: 1484, situacao: 'cancelada' })
    fireEvent.change(campo, { target: { value: '001484' } })
    enviar()
    expect(await screen.findByText('Este DAV foi cancelado: não tem devolução')).toBeInTheDocument()
    fireEvent.change(campo, { target: { value: 'abc' } })
    enviar()
    expect(await screen.findByText('Informe o número do DAV')).toBeInTheDocument()
    expect(m.lerItens).not.toHaveBeenCalled()
  })
})

describe('D19 · ligação com o D16 (menu ⋯)', () => {
  it('CX-05 · "Devolução" do menu abre esta janela para DAV finalizado e fica apagada no cancelado', async () => {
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
    expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Devolução' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001479' })) // já teve devolução: continua devolvendo o resto
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Devolução' }))
    expect(await screen.findByRole('dialog', { name: 'Devolução' })).toBeInTheDocument()
    expect(m.lerItens).toHaveBeenCalledWith('v-1479')
  })
})

describe('D19 · o banco é quem calcula: parcelas relidas, valores gravados e reembolso esperado', () => {
  it('CX-05 · relê as parcelas antes de enviar: se mudaram (baixa em outro terminal), mostra a conta nova e não envia', async () => {
    const mudadas = PARCELAS.map((p) => (p.parcela === 2 ? { ...p, principal_aberto: 20 } : p))
    m.lerVenda
      .mockResolvedValueOnce(vendaPrazo())
      .mockResolvedValue(vendaPrazo({ titulos: mudadas.map((p, i) => ({ id: `t${i}`, vencimento: p.vencimento, parcela: p.parcela, total_parcelas: 2, valor: 162, principal_aberto: p.principal_aberto, situacao: p.situacao })) }))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm') // 43,65: era tudo abatimento; agora a parcela 2/2 só tem 20,00 e 1/2 recebe o resto
    confirmar()
    expect(await screen.findByText('As parcelas mudaram desde que a tela abriu. Confira o novo abatimento e confirme de novo')).toBeInTheDocument()
    expect(m.devolver).not.toHaveBeenCalled()
    const tabela = within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('table', { name: 'Parcelas em aberto' })
    expect(within(within(tabela).getAllByRole('row')[2]).getAllByRole('cell')[2]).toHaveTextContent('20,00')
    // a conta nova já está na tela: confirmar de novo envia
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0].reembolsoEsperado).toBe(0)
  })

  it('CX-05 · parcelas iguais às da tela: relê e envia sem aviso', async () => {
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.lerVenda).toHaveBeenCalledTimes(2) // abrir + releitura das parcelas
    expect(screen.queryByText(/As parcelas mudaram/)).not.toBeInTheDocument()
  })

  it('CX-05 · venda que não é a prazo não precisa reler as parcelas', async () => {
    comoPix()
    bancoGrava(gravada(7.6, 0, 7.6))
    await abrir({ vendaId: 'v-1470' })
    marcar('OCB King Size Slim Premium')
    fireEvent.click(within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('radio', { name: 'Dinheiro' }))
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.lerVenda).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · o que o banco gravou é o que vale: abatido e reembolsado do banco no aviso e em aoDevolver', async () => {
    comoPix()
    bancoGrava(gravada(9.5, 0, 9.5))
    const aoDevolver = vi.fn()
    const aoConcluir = vi.fn()
    await abrir({ vendaId: 'v-1470', aoDevolver, aoConcluir })
    marcar('Seda Zomo King Size Rosa')
    fireEvent.click(within(screen.getByRole('region', { name: 'Reembolso' })).getByRole('radio', { name: 'Pix' }))
    confirmar()
    await waitFor(() => expect(aoDevolver).toHaveBeenCalledWith({ devolucaoId: 'dev-1', valor: 9.5, abatido: 0, volta: 9.5 }))
    expect(m.lerDevolucoesDaVenda).toHaveBeenCalledWith('v-1470')
    expect(String(aoConcluir.mock.calls[0][0]).replace(/ /g, ' ')).toBe('Devolução registrada: R$ 9,50 · R$ 9,50 em Pix')
  })

  it('CX-05 · o banco gravou outro valor que o previsto: a janela fica aberta dizendo quanto devolver e só fecha em Concluir', async () => {
    bancoGrava(gravada(43.65, 23.65, 20)) // previsto: 43,65 abatidos e 0 ao cliente
    const aoFechar = vi.fn()
    const aoDevolver = vi.fn()
    await abrir({ aoFechar, aoDevolver })
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText(/A devolução saiu diferente do previsto/)).toBeInTheDocument()
    expect(screen.getByText(/abatido das parcelas R\$ 23,65 \(previsto R\$ 43,65\); devolver ao cliente R\$ 20,00 em Dinheiro \(previsto R\$ 0,00\)/)).toBeInTheDocument()
    expect(aoDevolver).toHaveBeenCalledWith({ devolucaoId: 'dev-1', valor: 43.65, abatido: 23.65, volta: 20 })
    expect(aoFechar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(aoFechar).toHaveBeenCalled()
  })

  it('CX-05 · não deu para ler o que o banco gravou: avisa para conferir e não fecha sozinha', async () => {
    m.lerDevolucoesDaVenda.mockReset().mockResolvedValueOnce([]).mockRejectedValue(new Error('Failed to fetch'))
    const aoFechar = vi.fn()
    await abrir({ aoFechar })
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText(/Não deu para ler os valores gravados/)).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  it('CX-05 · reembolso diferente do esperado (recusa do banco): relê a venda e não grava', async () => {
    m.devolver.mockRejectedValue(new ErroRpc('reembolso_diferente', 'O reembolso mudou: confira o abatimento das parcelas'))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('O reembolso mudou: confira o abatimento das parcelas')).toBeInTheDocument()
    expect(m.lerVenda.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(screen.getByRole('button', { name: /Confirmar devolução/ })).toBeEnabled()
  })

  it('CX-05 · os dois parâmetros novos do banco só vão com a flag ligada (hoje desligadas)', () => {
    const pedido = { vendaId: 'v', itens: [{ itemId: 'i', quantidade: 1 }], forma: 'dinheiro' as const, uuidLocal: 'u-1', reembolsoEsperado: 12.5 }
    expect(IDEMPOTENCIA_NO_BANCO).toBe(false)
    expect(REEMBOLSO_ESPERADO_NO_BANCO).toBe(false)
    const hoje = argsDaDevolucao(pedido)
    expect(hoje).not.toHaveProperty('p_uuid_local')
    expect(hoje).not.toHaveProperty('p_reembolso_esperado')
    const depois = argsDaDevolucao(pedido, { uuid: true, esperado: true })
    expect(depois).toMatchObject({ p_uuid_local: 'u-1', p_reembolso_esperado: 12.5 })
    expect(argsDaDevolucao({ ...pedido, reembolsoEsperado: 0 }, { uuid: true, esperado: true })).toHaveProperty('p_reembolso_esperado', 0)
  })

  it('CX-05 · mesmoAbatimento compara parcela a parcela, o abatido e o que volta', () => {
    const a = abatimentoDasParcelas(PARCELAS, 43.65)
    expect(mesmoAbatimento(a, abatimentoDasParcelas(PARCELAS, 43.65))).toBe(true)
    expect(mesmoAbatimento(a, abatimentoDasParcelas(PARCELAS, 40))).toBe(false)
    expect(mesmoAbatimento(a, abatimentoDasParcelas(PARCELAS.map((p) => (p.parcela === 2 ? { ...p, principal_aberto: 20 } : p)), 43.65))).toBe(false)
    expect(mesmoAbatimento(a, abatimentoDasParcelas([PARCELAS[0]], 43.65))).toBe(false)
  })
})

describe('D19 · duplo envio e resposta perdida (risco de abater e reembolsar em dobro)', () => {
  it('CX-05 · dois envios no mesmo instante mandam uma devolução só', async () => {
    let liberar: (id: string) => void = () => {}
    m.devolver.mockReturnValue(new Promise<string>((r) => (liberar = r)))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    const form = document.getElementById(screen.getByRole('button', { name: /Confirmar devolução/ }).getAttribute('form') as string) as HTMLFormElement
    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
      await Promise.resolve()
    })
    await waitFor(() => expect(m.devolver).toHaveBeenCalledTimes(1))
    await act(async () => liberar('dev-1'))
    expect(m.devolver).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · o mesmo uuid em todas as tentativas; outra lista de itens, outro uuid', async () => {
    m.devolver.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor')).mockResolvedValue('dev-1')
    m.lerDevolucoesDaVenda.mockReset().mockResolvedValue([])
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    await screen.findByText('Sem resposta do servidor. A devolução não foi registrada: confirme de novo')
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalledTimes(2))
    expect(m.devolver.mock.calls[0][0].uuidLocal).toBe(m.devolver.mock.calls[1][0].uuidLocal)
  })

  it('CX-05 · sem resposta, mas o banco gravou: relê as devoluções da venda e conclui sem devolver de novo', async () => {
    m.lerDevolucoesDaVenda.mockReset().mockResolvedValueOnce([]).mockResolvedValue([gravada(43.65, 43.65, 0, 'dev-9')])
    m.devolver.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const aoDevolver = vi.fn()
    await abrir({ aoDevolver })
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    await waitFor(() => expect(aoDevolver).toHaveBeenCalledWith(expect.objectContaining({ devolucaoId: 'dev-9', abatido: 43.65, volta: 0 })))
    expect(m.devolver).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · sem resposta e nada gravado (só as de antes): libera o botão e a nova tentativa sai', async () => {
    m.lerDevolucoesDaVenda.mockReset().mockResolvedValue([gravada(43.65, 43.65, 0, 'dev-antiga')])
    m.devolver.mockRejectedValueOnce(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo')).mockResolvedValue('dev-1')
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('Sem resposta do servidor. A devolução não foi registrada: confirme de novo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar devolução/ })).toBeEnabled()
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalledTimes(2))
  })

  it('CX-05 · sem resposta e a conferência também falha: botão travado até conferir', async () => {
    m.lerDevolucoesDaVenda.mockReset().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue([gravada(43.65, 43.65, 0, 'dev-9')])
    m.devolver.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const aoDevolver = vi.fn()
    await abrir({ aoDevolver })
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('Conferindo se a devolução foi registrada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar devolução/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Conferir de novo' }))
    await waitFor(() => expect(aoDevolver).toHaveBeenCalledWith(expect.objectContaining({ devolucaoId: 'dev-9' })))
    expect(m.devolver).toHaveBeenCalledTimes(1)
  })

  it('CX-05 · recusa de regra (caixa fechado) não é resposta perdida: libera o botão sem reler', async () => {
    m.devolver.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    confirmar()
    expect(await screen.findByText('Caixa fechado')).toBeInTheDocument()
    expect(m.lerDevolucoesDaVenda).toHaveBeenCalledTimes(1) // só o retrato de antes do envio
    expect(screen.getByRole('button', { name: /Confirmar devolução/ })).toBeEnabled()
  })

  it('CX-05 · a devolução gravada é a nova do mesmo valor, nunca uma que já existia', () => {
    const antes = [{ id: 'a', valorTotal: 43.65 }]
    expect(devolucaoGravada(antes, [{ id: 'a', valorTotal: 43.65 }], 43.65)).toBeNull()
    expect(devolucaoGravada(antes, [{ id: 'a', valorTotal: 43.65 }, { id: 'b', valorTotal: 10 }], 43.65)).toBeNull()
    expect(devolucaoGravada(antes, [{ id: 'a', valorTotal: 43.65 }, { id: 'b', valorTotal: 43.65 }], 43.65)?.id).toBe('b')
  })
})

describe('D19 · Configurações › Forma de reembolso e quem já tem a permissão', () => {
  const pagamentos = [
    { forma_id: 'f-din', forma: 'Dinheiro', tipo: 'dinheiro', ativo: true },
    { forma_id: 'f-pix', forma: 'Pix', tipo: 'pix', ativo: true },
    { forma_id: 'f-pz', forma: 'PRAZO', tipo: 'prazo', ativo: true },
  ]

  it('CX-05 · cada modo mostra só o que a configuração permite', () => {
    expect(opcoesDeReembolso(pagamentos, 'escolher').map((o) => o.id)).toEqual(['dinheiro', 'forma:f-pix', 'credito_cliente'])
    expect(opcoesDeReembolso(pagamentos, 'dinheiro').map((o) => o.id)).toEqual(['dinheiro'])
    expect(opcoesDeReembolso(pagamentos, 'credito_cliente').map((o) => o.id)).toEqual(['credito_cliente'])
    expect(opcoesDeReembolso(pagamentos, 'forma_original').map((o) => o.id)).toEqual(['dinheiro', 'forma:f-pix'])
    expect(opcoesDeReembolso([pagamentos[1]], 'forma_original').map((o) => o.id)).toEqual(['forma:f-pix'])
    expect(opcoesDeReembolso([pagamentos[2]], 'forma_original').map((o) => o.id)).toEqual(['dinheiro'])
  })

  it('CX-05 · modo "dinheiro": só Dinheiro, já valendo; a devolução sai em dinheiro sem escolher', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, formaReembolso: 'dinheiro' })
    comoPix()
    bancoGrava(gravada(9.5, 0, 9.5))
    await abrir({ vendaId: 'v-1470' })
    marcar('Seda Zomo King Size Rosa')
    const radios = within(screen.getByRole('region', { name: 'Reembolso' })).getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Dinheiro'])
    expect(radios[0]).toBeChecked()
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0]).toMatchObject({ forma: 'dinheiro' })
  })

  it('CX-05 · modo "forma original" numa venda paga no Pix: só Pix, volta pela forma do pagamento', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, formaReembolso: 'forma_original' })
    comoPix()
    bancoGrava(gravada(7.6, 0, 7.6))
    await abrir({ vendaId: 'v-1470' })
    marcar('OCB King Size Slim Premium')
    const radios = within(screen.getByRole('region', { name: 'Reembolso' })).getAllByRole('radio')
    expect(radios).toHaveLength(1)
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.devolver.mock.calls[0][0]).toMatchObject({ forma: 'forma', formaId: 'f-pix' })
  })

  it('CX-05 · modo "crédito do cliente" numa venda sem cliente: pede o cliente do crédito', async () => {
    m.lerRegras.mockResolvedValue({ ...REGRAS, formaReembolso: 'credito_cliente' })
    comoPix()
    await abrir({ vendaId: 'v-1470' })
    marcar('OCB King Size Slim Premium')
    expect(screen.getByText('Cliente para o crédito')).toBeInTheDocument()
    confirmar()
    expect(await screen.findByText('Informe um cliente cadastrado')).toBeInTheDocument()
    expect(m.devolver).not.toHaveBeenCalled()
  })

  it('CX-05 · quem já tem a permissão da senha não vê o campo nem digita senha (senha ligada)', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'supervisor_caixa', terminal: TERMINAL_01, permissoes: ['venda.devolucao', 'venda.devolucao_autorizar'] })
    m.lerRegras.mockResolvedValue({ ...REGRAS, pedeSenha: true })
    await abrir()
    marcar('Dichavador metal 4 partes 50 mm')
    expect(screen.queryByRole('group', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    confirmar()
    await waitFor(() => expect(m.devolver).toHaveBeenCalled())
    expect(m.autorizadores).not.toHaveBeenCalled()
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.devolver.mock.calls[0][0].token).toBeNull()
  })

  it('CX-05 · fora do prazo: quem tem venda.troca_fora_prazo também passa direto; quem não tem vê o campo', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'supervisor_caixa', terminal: TERMINAL_01, permissoes: ['venda.devolucao', 'venda.troca_fora_prazo'] })
    m.lerVenda.mockImplementation(async () => vendaPrazo({ data_limite_troca: '2026-11-20' }))
    await abrir()
    expect(await screen.findByText('Fora do prazo de devolução')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(m.autorizadores).not.toHaveBeenCalled()
  })
})
