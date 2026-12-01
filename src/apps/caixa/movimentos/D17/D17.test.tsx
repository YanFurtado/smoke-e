// D17 · Cancelar venda finalizada (CX-03): motivo → senha do supervisor → "o que acontece" vindo do banco.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { AGORA, detalheExemplo, LISTA } from '../D16/exemplo'
import DavsEmitidos from '../D16/Tela'
import type { PreviaCancelamento } from './banco'
import { JanelaCancelarVenda } from './JanelaCancelarVenda'
import { efeitosDoCancelamento, MOTIVOS, rotuloDoEstorno } from './regras'

const m = vi.hoisted(() => ({
  lerVenda: vi.fn(),
  lerPrevia: vi.fn(),
  cancelar: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
  listarDavs: vi.fn(),
  lerDetalhe: vi.fn(),
}))
vi.mock('./banco', async (original) => ({ ...(await original<typeof import('./banco')>()), lerVenda: m.lerVenda, lerPrevia: m.lerPrevia, cancelar: m.cancelar }))
vi.mock('../D16/banco', async (original) => ({ ...(await original<typeof import('../D16/banco')>()), listarDavs: m.listarDavs, lerDetalhe: m.lerDetalhe }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), autorizadores: m.autorizadores, autorizar: m.autorizar }))

const PREVIA: PreviaCancelamento = {
  pode_cancelar: true,
  bloqueio: null,
  produtos: [
    { descricao: 'Seda Zomo King Size Brown', quantidade: 2 },
    { descricao: 'Papelito Marrom', quantidade: 1 },
    { descricao: 'Essência Zomo Love', quantidade: 4 },
  ],
  sai_do_historico: true,
  dinheiro_devolver: 40,
  credito_volta: 12,
  credito_troca_volta: 0,
  credito_troca_modo: null,
  prazo_cancelado: 0,
  estornos: [{ forma: 'Pix', tipo: 'pix', valor: 43 }],
}

const venda1482 = () => ({ ...detalheExemplo('v-1482'), total: 95 })

function Janela({ aoConcluir = vi.fn(), aoFechar = vi.fn() }: { aoConcluir?: (a?: string) => void; aoFechar?: () => void }) {
  return (
    <MemoryRouter initialEntries={['/caixa']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<JanelaCancelarVenda vendaId="v-1482" aberta aoFechar={aoFechar} aoConcluir={aoConcluir} />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

async function abrir(props: Parameters<typeof Janela>[0] = {}) {
  const r = render(<Janela {...props} />)
  await screen.findByRole('dialog', { name: 'Cancelar venda DAV 001482' })
  await screen.findByText('7 unidades voltam para a frente de loja')
  return r
}

const botaoCancelar = () => screen.getByRole('button', { name: /^Cancelar venda/ })

function comoSupervisor() {
  definirSessaoTeste({ nome: 'Carla', perfil: 'supervisor_caixa', terminal: TERMINAL_01, permissoes: ['venda.cancelar_finalizada'] })
}

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['venda.ver_emitidas'] })
  m.lerVenda.mockReset().mockResolvedValue(venda1482())
  m.lerPrevia.mockReset().mockResolvedValue(PREVIA)
  m.cancelar.mockReset().mockResolvedValue('canc-1')
  m.autorizadores.mockReset().mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.autorizar.mockReset().mockResolvedValue('token-1')
  m.listarDavs.mockReset().mockResolvedValue([])
  m.lerDetalhe.mockReset().mockImplementation(async (id: string) => detalheExemplo(id))
})
afterEach(() => reiniciarSessaoTeste())

describe('D17 · o que acontece (regras puras)', () => {
  it('CX-03 · produtos voltam à frente, histórico, dinheiro, crédito e estorno no Pix, na ordem da especificação', () => {
    expect(efeitosDoCancelamento(PREVIA).map((e) => [e.texto, e.valor])).toEqual([
      ['7 unidades voltam para a frente de loja', undefined],
      ['A compra sai do histórico do cliente', undefined],
      ['Devolver em dinheiro', 40],
      ['Crédito do cliente que volta', 12],
      ['Estornar no Pix', 43],
    ])
  })

  it('CX-03 · sem cliente não fala de histórico; uma unidade no singular; só aparece o que tem valor', () => {
    const e = efeitosDoCancelamento({ ...PREVIA, produtos: [{ descricao: 'x', quantidade: 1 }], sai_do_historico: false, dinheiro_devolver: 0, credito_volta: 0, estornos: [] })
    expect(e.map((x) => x.texto)).toEqual(['1 unidade volta para a frente de loja'])
  })

  it('CX-03 · maquininha (crédito e débito), outras formas e o prazo que falta pagar', () => {
    expect(rotuloDoEstorno({ forma: 'Débito', tipo: 'debito' })).toBe('Estornar na maquininha · Débito')
    expect(rotuloDoEstorno({ forma: 'Crédito', tipo: 'credito' })).toBe('Estornar na maquininha · Crédito')
    expect(rotuloDoEstorno({ forma: 'Vale', tipo: 'vale' })).toBe('Estornar em Vale')
    const e = efeitosDoCancelamento({ ...PREVIA, estornos: [], prazo_cancelado: 150, dinheiro_devolver: 0, credito_volta: 0 })
    expect(e.find((x) => x.chave === 'prazo')).toMatchObject({ texto: 'O que falta pagar a prazo é cancelado', valor: 150 })
  })

  it('CX-03 · os motivos fixos da especificação, com os códigos do banco', () => {
    expect(MOTIVOS.map((x) => [x.id, x.rotulo])).toEqual([
      ['cliente_desistiu', 'Cliente desistiu'],
      ['erro_lancamento', 'Erro de lançamento'],
      ['produto_defeito', 'Produto com defeito'],
      ['outro', 'Outro'],
    ])
  })
})

describe('D17 · Cancelar venda finalizada', () => {
  it('CX-03 · mostra a venda, os quatro motivos e o que acontece antes de confirmar', async () => {
    await abrir()
    expect(screen.getByText(/Mariana Albuquerque · 24\/11\/2026 17:12 · Arthur/)).toBeInTheDocument()
    expect(screen.getByText('R$ 95,00')).toBeInTheDocument()
    const grupo = screen.getByRole('radiogroup', { name: 'Motivo' })
    expect(within(grupo).getAllByRole('radio')).toHaveLength(4)
    expect(within(grupo).getByRole('radio', { name: 'Cliente desistiu' })).toBeChecked()
    const efeitos = screen.getByRole('region', { name: 'O que acontece' })
    expect(within(efeitos).getByText('7 unidades voltam para a frente de loja')).toBeInTheDocument()
    expect(within(efeitos).getByText('A compra sai do histórico do cliente')).toBeInTheDocument()
    expect(within(efeitos).getByText('Devolver em dinheiro')).toBeInTheDocument()
    expect(within(efeitos).getByText('R$ 40,00')).toBeInTheDocument()
    expect(within(efeitos).getByText('Crédito do cliente que volta')).toBeInTheDocument()
    expect(within(efeitos).getByText('Estornar no Pix')).toBeInTheDocument()
    expect(m.lerPrevia).toHaveBeenCalledWith('v-1482')
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  it('CX-03 · operador: motivo → senha do supervisor → cancela com o token; o D16 relê a lista', async () => {
    const aoConcluir = vi.fn()
    const aoFechar = vi.fn()
    await abrir({ aoConcluir, aoFechar })
    fireEvent.click(screen.getByRole('radio', { name: 'Erro de lançamento' }))
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'Digitei o produto errado' } })
    fireEvent.click(botaoCancelar())
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    expect(m.cancelar).not.toHaveBeenCalled() // a senha vem antes
    expect(within(s).getByText('Cancelar venda DAV 001482')).toBeInTheDocument()
    expect(within(s).getByText('Erro de lançamento · R$ 95,00')).toBeInTheDocument()
    expect(within(s).getByLabelText('Quem autoriza')).toHaveValue('u-carla')
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'abc123' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(aoConcluir).toHaveBeenCalledWith('DAV 001482 cancelado'))
    expect(m.autorizar).toHaveBeenCalledWith({ p_acao: 'venda.cancelar_finalizada', p_autorizador_id: 'u-carla', p_senha: 'abc123', p_motivo: 'Cancelar venda DAV 001482 · Erro de lançamento' })
    expect(m.cancelar).toHaveBeenCalledWith({ vendaId: 'v-1482', motivo: 'erro_lancamento', observacao: 'Digitei o produto errado', token: 'token-1' })
    expect(aoFechar).toHaveBeenCalled()
  })

  it('CX-03 · "Outro" exige a observação: sem ela não passa para a senha nem chama o banco', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }))
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('Descreva o motivo')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).not.toBeInTheDocument()
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.cancelar).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'Cliente trocou de ideia no balcão' } })
    fireEvent.click(botaoCancelar())
    expect(await screen.findByRole('dialog', { name: 'Senha do supervisor' })).toBeInTheDocument()
  })

  it('CX-03 · senha incorreta: a mensagem do banco aparece, a senha é limpa e nada é cancelado', async () => {
    m.autorizar.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    await abrir()
    fireEvent.click(botaoCancelar())
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'errada' } })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await within(s).findByText('Senha incorreta')).toBeInTheDocument()
    expect(within(s).getByLabelText('Senha')).toHaveValue('')
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  it('CX-03 · sem digitar a senha o botão Autorizar não chama o banco', async () => {
    await abrir()
    fireEvent.click(botaoCancelar())
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.click(within(s).getByRole('button', { name: /Autorizar/ }))
    expect(await within(s).findByText('Informe a senha')).toBeInTheDocument()
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  it('CX-03 · Esc na senha volta ao motivo; Esc no motivo fecha sem cancelar', async () => {
    const aoFechar = vi.fn()
    await abrir({ aoFechar })
    fireEvent.click(botaoCancelar())
    await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(await screen.findByRole('dialog', { name: 'Cancelar venda DAV 001482' })).toBeInTheDocument()
    expect(aoFechar).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  it('CX-03 · supervisor logado não digita senha: confirma no Sim/Não e cancela sem token', async () => {
    comoSupervisor()
    const aoConcluir = vi.fn()
    await abrir({ aoConcluir })
    fireEvent.click(botaoCancelar())
    const sn = await screen.findByRole('dialog', { name: 'Cancelar venda' })
    expect(within(sn).getByText('Cancelar o DAV 001482?')).toBeInTheDocument()
    fireEvent.click(within(sn).getByRole('button', { name: /Não/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cancelar venda' })).not.toBeInTheDocument())
    expect(m.cancelar).not.toHaveBeenCalled()
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    await waitFor(() => expect(aoConcluir).toHaveBeenCalledWith('DAV 001482 cancelado'))
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.cancelar).toHaveBeenCalledWith({ vendaId: 'v-1482', motivo: 'cliente_desistiu', observacao: undefined, token: null })
  })

  it('CX-03 · se o banco pedir a senha mesmo assim (permissão mudou), a janela passa para o passo da senha', async () => {
    comoSupervisor()
    m.cancelar.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Peça a senha do supervisor'))
    await abrir()
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    expect(await screen.findByRole('dialog', { name: 'Senha do supervisor' })).toBeInTheDocument()
    expect(screen.getByText('Esta função pede a senha do supervisor')).toBeInTheDocument()
  })

  it.each([
    ['prazo com parcela paga', 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber'],
    ['venda com devolução', 'Venda que já teve devolução não pode ser cancelada'],
    ['DAV importado', 'DAV importado: cancele a NFC-e'],
  ])('CX-03 · bloqueio (%s): mostra o motivo do banco e trava o botão', async (_nome, bloqueio) => {
    m.lerPrevia.mockResolvedValue({ ...PREVIA, pode_cancelar: false, bloqueio })
    render(<Janela />)
    expect(await screen.findByText(bloqueio)).toBeInTheDocument()
    expect(botaoCancelar()).toBeDisabled()
    fireEvent.click(botaoCancelar())
    expect(m.autorizar).not.toHaveBeenCalled()
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  it('CX-03 · a recusa do banco depois da prévia (baixou uma parcela no meio) mostra o bloqueio de agora', async () => {
    comoSupervisor()
    m.cancelar.mockRejectedValue(new ErroRpc('cancelamento_bloqueado', 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber'))
    await abrir()
    m.lerPrevia.mockResolvedValue({ ...PREVIA, pode_cancelar: false, bloqueio: 'Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber' })
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    expect(await screen.findByText('Esta venda tem parcela paga: primeiro desfaça as baixas em Contas a receber')).toBeInTheDocument()
    await waitFor(() => expect(botaoCancelar()).toBeDisabled())
  })

  it('CX-03 · caixa fechado ou outra falha do banco aparece na janela e a venda continua como está', async () => {
    comoSupervisor()
    m.cancelar.mockRejectedValue(new ErroRpc('caixa_fechado', 'Caixa fechado'))
    const aoConcluir = vi.fn()
    await abrir({ aoConcluir })
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    expect(await screen.findByText('Caixa fechado')).toBeInTheDocument()
    expect(aoConcluir).not.toHaveBeenCalled()
  })
})

describe('D17 · cancelamento repetido, duplo envio e crédito de troca', () => {
  it('CX-03 · resposta perdida: a nova tentativa volta "bloqueado", a venda já está cancelada e a janela conclui como já cancelado', async () => {
    comoSupervisor()
    const aoConcluir = vi.fn()
    const aoFechar = vi.fn()
    m.cancelar.mockRejectedValue(new ErroRpc('cancelamento_bloqueado', 'Esta venda não está finalizada'))
    await abrir({ aoConcluir, aoFechar })
    m.lerVenda.mockResolvedValue({ ...venda1482(), situacao: 'cancelada' })
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    await waitFor(() => expect(aoConcluir).toHaveBeenCalledWith('DAV já cancelado'))
    expect(aoFechar).toHaveBeenCalled()
    expect(screen.queryByText('Esta venda não está finalizada')).not.toBeInTheDocument()
  })

  it('CX-03 · bloqueado de verdade (venda ainda finalizada): não conclui, mostra o bloqueio de agora', async () => {
    comoSupervisor()
    const aoConcluir = vi.fn()
    m.cancelar.mockRejectedValue(new ErroRpc('cancelamento_bloqueado', 'Venda que já teve devolução não pode ser cancelada'))
    await abrir({ aoConcluir })
    m.lerPrevia.mockResolvedValue({ ...PREVIA, pode_cancelar: false, bloqueio: 'Venda que já teve devolução não pode ser cancelada' })
    fireEvent.click(botaoCancelar())
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Cancelar venda' })).getByRole('button', { name: /Cancelar venda/ }))
    expect(await screen.findByText('Venda que já teve devolução não pode ser cancelada')).toBeInTheDocument()
    expect(aoConcluir).not.toHaveBeenCalled()
  })

  it('CX-03 · dois envios no mesmo instante (antes do render) cancelam uma vez só', async () => {
    let liberar: (id: string) => void = () => {}
    m.cancelar.mockReturnValue(new Promise<string>((r) => (liberar = r)))
    await abrir()
    fireEvent.click(botaoCancelar())
    const s = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(s).getByLabelText('Senha'), { target: { value: 'abc123' } })
    const form = s.querySelector('form') as HTMLFormElement
    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
      await Promise.resolve()
    })
    await waitFor(() => expect(m.cancelar).toHaveBeenCalledTimes(1))
    await act(async () => liberar('canc-1'))
    expect(m.autorizar).toHaveBeenCalledTimes(1)
    expect(m.cancelar).toHaveBeenCalledTimes(1)
  })

  it('CX-03 · a prévia mostra a parte do crédito que veio de troca (volta como crédito do cliente) sem somar de novo', async () => {
    m.lerPrevia.mockResolvedValue({ ...PREVIA, credito_volta: 37, credito_troca_volta: 25, credito_troca_modo: 'credito_do_cliente' })
    await abrir()
    const efeitos = screen.getByRole('region', { name: 'O que acontece' })
    expect(within(efeitos).getByText('Crédito do cliente que volta')).toBeInTheDocument()
    expect(within(efeitos).getByText('R$ 37,00')).toBeInTheDocument()
    expect(within(efeitos).getByText('Do crédito de troca usado (volta como crédito do cliente)')).toBeInTheDocument()
    expect(within(efeitos).getByText('R$ 25,00')).toBeInTheDocument()
  })

  it('CX-03 · venda com troca não desfeita ou crédito de troca sem cliente: o bloqueio do banco trava o botão', async () => {
    const b = 'Venda que já teve troca não pode ser cancelada (a troca precisa estar desfeita)'
    m.lerPrevia.mockResolvedValue({ ...PREVIA, pode_cancelar: false, bloqueio: b })
    render(<Janela />)
    expect(await screen.findByText(b)).toBeInTheDocument()
    expect(botaoCancelar()).toBeDisabled()
  })

  it('CX-03 · sem crédito de troca na prévia (zero), a linha de detalhe não aparece', () => {
    expect(efeitosDoCancelamento(PREVIA).some((e) => e.chave === 'credito-troca')).toBe(false)
    const e = efeitosDoCancelamento({ ...PREVIA, credito_volta: 12.5, credito_troca_volta: 12.5, credito_troca_modo: 'credito_do_cliente' })
    expect(e.find((x) => x.chave === 'credito')).toMatchObject({ valor: 12.5 })
    expect(e.find((x) => x.chave === 'credito-troca')).toMatchObject({ valor: 12.5, sub: true })
  })
})

describe('D17 · ligação com o D16 (menu ⋯)', () => {
  it('CX-03 · "Cancelar cupom" do menu abre esta janela só para DAV finalizado sem devolução', async () => {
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
    // devolvido: apagado
    await screen.findByText('001479')
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001479' }))
    expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Cancelar cupom' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    // cancelado: apagado
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001484' }))
    expect(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Cancelar cupom' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    // finalizado: abre
    fireEvent.click(screen.getByRole('button', { name: 'Ações do DAV 001482' }))
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Cancelar cupom' }))
    expect(await screen.findByRole('dialog', { name: 'Cancelar venda DAV 001482' })).toBeInTheDocument()
  })
})
