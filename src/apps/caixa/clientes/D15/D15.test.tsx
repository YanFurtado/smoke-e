import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ErroRpc } from '@/lib/rpc'
import { HistoricoCliente, type HistoricoClienteProps } from './index'
import { CPF_MARIANA, fichaDe, historicoDe, historicoFalso } from './dados-teste'
import {
  buscaParaOBanco,
  documentoFormatado,
  idadeDoCliente,
  inicialDoMes,
  nascimentoEIdade,
  nomeDoMes,
  pagamentoResumido,
  porcentagens,
  quantidade,
  textoItens,
} from './formato'
import rota from './rota'

const rpc = vi.hoisted(() => ({ fichaCliente: vi.fn(), historicoCliente: vi.fn() }))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

function abrir(props: Partial<HistoricoClienteProps> = {}) {
  const aoFechar = vi.fn()
  const r = render(<HistoricoCliente aberta clienteId="c-mariana" nome="Mariana Albuquerque" aoFechar={aoFechar} {...props} />)
  return { aoFechar, ...r }
}

const janela = () => screen.findByRole('dialog', { name: /Histórico de/ })
const busca = () => screen.getByRole('searchbox', { name: 'Buscar por produto ou número do DAV' })

beforeEach(() => {
  rpc.fichaCliente.mockImplementation(async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id))
  rpc.historicoCliente.mockImplementation(async (a: unknown) => historicoDe(a))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('D15 · Histórico completo do cliente', () => {
  it('rota de desenvolvimento: código D15, permissão clientes.ver', () => {
    expect(rota).toMatchObject({ codigo: 'D15', app: 'caixa', permissao: 'clientes.ver' })
  })

  it('CL-02 · topo com compras, total, ticket médio, itens, "compra a cada 13 dias" e última compra (12 meses)', async () => {
    abrir()
    const j = await janela()
    const topo = within(j).getByLabelText('Resumo')
    await waitFor(() => expect(topo).toHaveTextContent('Compras9'))
    expect(topo).toHaveTextContent('Total gastoR$ 699,30')
    expect(topo).toHaveTextContent('Ticket médioR$ 77,70')
    expect(topo).toHaveTextContent('Itens comprados15')
    expect(topo).toHaveTextContent('Compra a cada13 dias')
    expect(topo).toHaveTextContent('Última compra21/11/2026')
    expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: '12m' })
  })

  it('CL-02 · título com o nome e filtros 30 dias, 90 dias, 12 meses (marcado) e Tudo', async () => {
    abrir()
    const j = await janela()
    expect(j).toHaveAccessibleName('Histórico de Mariana Albuquerque')
    const filtros = within(j).getByRole('radiogroup', { name: 'Período' })
    expect(within(filtros).getAllByRole('radio').map((r) => r.textContent)).toEqual(['30 dias', '90 dias', '12 meses', 'Tudo'])
    expect(within(filtros).getByRole('radio', { name: '12 meses' })).toHaveAttribute('aria-checked', 'true')
  })

  it('CL-02 · cada filtro vai ao banco com o seu período e traz só as compras dele', async () => {
    abrir()
    const j = await janela()
    await within(j).findByText('Novembro de 2026')
    fireEvent.click(within(j).getByRole('radio', { name: '30 dias' }))
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: '30d' }))
    // 30 dias antes de 24/11 é 25/10: de outubro só sobra a compra de 31/10
    await waitFor(() => expect(within(j).getByText('Outubro de 2026').closest('button')).toHaveTextContent('1 compra'))
    expect(within(j).queryByRole('button', { name: 'Compra 000952' })).toBeNull()
    expect(within(j).getByRole('button', { name: 'Compra 001067' })).toBeInTheDocument()
    expect(within(j).getByText('Novembro de 2026')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('radio', { name: 'Tudo' }))
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: 'tudo' }))
    expect(await within(j).findByText('Março de 2025')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('radio', { name: '90 dias' }))
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: '90d' }))
    await waitFor(() => expect(within(j).queryByText('Março de 2025')).toBeNull())
  })

  it('CL-02 · compras agrupadas por mês com a quantidade e o total do mês; a primeira já vem aberta com os itens', async () => {
    abrir()
    const j = await janela()
    const novembro = (await within(j).findByText('Novembro de 2026')).closest('button')!
    expect(novembro).toHaveTextContent('4 compras')
    expect(novembro).toHaveTextContent('312,40')
    expect(within(j).getByText('Outubro de 2026').closest('button')).toHaveTextContent('5 compras')
    expect(within(j).getByText('Outubro de 2026').closest('button')).toHaveTextContent('386,90')
    const itens = within(j).getByRole('region', { name: 'Itens da compra 001431' })
    expect(within(itens).getAllByRole('listitem')).toHaveLength(5)
    expect(itens).toHaveTextContent('Seda Zomo King Size Brown')
    expect(itens).toHaveTextContent('006264')
    expect(itens).toHaveTextContent('2 × 5,00')
    expect(itens).toHaveTextContent('Desconto 5,00 · Pagamento Pix + Dinheiro + Crédito do cliente · Operador Arthur')
  })

  it('CL-02 · linha da compra com data e hora, número, itens, pagamento resumido e total', async () => {
    abrir()
    const j = await janela()
    const linha = await within(j).findByRole('button', { name: 'Compra 001431' })
    expect(linha).toHaveTextContent('21/11 17:12')
    expect(linha).toHaveTextContent('001431')
    expect(linha).toHaveTextContent('7 itens')
    expect(linha).toHaveTextContent('Pix + 2')
    expect(linha).toHaveTextContent('95,00')
    expect(within(j).getByRole('button', { name: 'Compra 001302' })).toHaveTextContent('1 item')
  })

  it('CL-02 · clicar numa compra abre os itens; clicar de novo fecha; abrir outra fecha a anterior', async () => {
    abrir()
    const j = await janela()
    await within(j).findByRole('region', { name: 'Itens da compra 001431' })
    fireEvent.click(within(j).getByRole('button', { name: 'Compra 001302' }))
    expect(within(j).getByRole('region', { name: 'Itens da compra 001302' })).toBeInTheDocument()
    expect(within(j).queryByRole('region', { name: 'Itens da compra 001431' })).toBeNull()
    fireEvent.click(within(j).getByRole('button', { name: 'Compra 001302' }))
    expect(within(j).queryByRole('region', { name: /Itens da compra/ })).toBeNull()
  })

  it('CL-02 · clicar no mês recolhe e abre as compras dele', async () => {
    abrir()
    const j = await janela()
    const outubro = (await within(j).findByText('Outubro de 2026')).closest('button')!
    expect(within(j).getByRole('button', { name: 'Compra 000952' })).toBeInTheDocument()
    fireEvent.click(outubro)
    expect(within(j).queryByRole('button', { name: 'Compra 000952' })).toBeNull()
    expect(outubro).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(outubro)
    expect(within(j).getByRole('button', { name: 'Compra 000952' })).toBeInTheDocument()
  })

  it('CL-02 · busca por produto vai ao banco (p_busca) depois que a pessoa para de digitar', async () => {
    abrir()
    const j = await janela()
    await within(j).findByText('Novembro de 2026')
    fireEvent.change(busca(), { target: { value: 'piteira' } })
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: '12m', p_busca: 'piteira' }))
    await waitFor(() => expect(within(j).getAllByRole('button', { name: /^Compra / })).toHaveLength(1))
    expect(within(j).getByRole('button', { name: 'Compra 001431' })).toBeInTheDocument()
  })

  it('CL-02 · busca pelo número do DAV com zeros à esquerda ("001302") manda 1302', async () => {
    abrir()
    const j = await janela()
    await within(j).findByText('Novembro de 2026')
    fireEvent.change(busca(), { target: { value: '001302' } })
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana', p_periodo: '12m', p_busca: '1302' }))
    await waitFor(() => expect(within(j).getAllByRole('button', { name: /^Compra / })).toHaveLength(1))
    expect(within(j).getByRole('button', { name: 'Compra 001302' })).toBeInTheDocument()
  })

  it('CL-02 · busca sem resultado diz "Nenhuma compra com essa busca"', async () => {
    abrir()
    const j = await janela()
    await within(j).findByText('Novembro de 2026')
    fireEvent.change(busca(), { target: { value: 'zzzz' } })
    expect(await within(j).findByText('Nenhuma compra com essa busca')).toBeInTheDocument()
  })

  it('CL-02 · a resposta atrasada de uma busca antiga não sobrescreve a atual', async () => {
    let liberar: () => void = () => {}
    const atrasada = new Promise<void>((r) => (liberar = r))
    rpc.historicoCliente.mockImplementation(async (a: unknown) => {
      if ((a as { p_busca?: string }).p_busca === 'seda') await atrasada
      return historicoDe(a)
    })
    abrir()
    const j = await janela()
    await within(j).findByText('Novembro de 2026')
    fireEvent.change(busca(), { target: { value: 'seda' } })
    await waitFor(() => expect(rpc.historicoCliente).toHaveBeenCalledWith(expect.objectContaining({ p_busca: 'seda' })))
    fireEvent.change(busca(), { target: { value: 'carvao' } })
    expect(await within(j).findByText('Nenhuma compra com essa busca')).toBeInTheDocument()
    await act(async () => {
      liberar()
      await atrasada
    })
    expect(within(j).getByText('Nenhuma compra com essa busca')).toBeInTheDocument()
  })

  it('CL-02 · lateral: cadastro completo com CPF, telefone, e-mail, nascimento e idade, cidade/UF e cliente desde', async () => {
    abrir()
    const j = await janela()
    const cadastro = await within(j).findByRole('region', { name: 'Cadastro' })
    await waitFor(() => expect(cadastro).toHaveTextContent('CPF123.456.789-09'))
    expect(cadastro).toHaveTextContent('Telefone(87) 98841-2207')
    expect(cadastro).toHaveTextContent('E-mailmari.alb@gmail.com')
    expect(cadastro).toHaveTextContent('Nascimento27/11/1997 · 28 anos')
    expect(cadastro).toHaveTextContent('Cidade/UFPetrolina–PE')
    expect(cadastro).toHaveTextContent('Cliente desde12/03/2024')
    expect(cadastro).toHaveTextContent('Saldo de créditoR$ 12,00')
    expect(rpc.fichaCliente).toHaveBeenCalledWith({ p_cliente_id: 'c-mariana' })
  })

  it('CL-02 · lateral: 10 mais comprados, gasto por mês (12 meses) e Como paga com os percentuais', async () => {
    abrir()
    const j = await janela()
    const top = await within(j).findByRole('region', { name: '10 mais comprados' })
    await waitFor(() => expect(within(top).getAllByRole('listitem')).toHaveLength(10))
    expect(within(top).getAllByRole('listitem')[0]).toHaveTextContent('1Seda Zomo King Size Brown38')
    expect(within(top).getAllByRole('listitem')[9]).toHaveTextContent('10Dichavador metal 4 partes2')
    const grafico = within(j).getByRole('img', { name: /Gasto por mês nos últimos 12 meses/ })
    const rotulo = (grafico.getAttribute('aria-label') ?? '').replace(/\u00a0/g, ' ')
    expect(rotulo).toContain('Novembro de 2026: R$ 312,40')
    expect(rotulo).toContain('Dezembro de 2025: R$ 150,00')
    expect(grafico.children).toHaveLength(12)
    expect(grafico).toHaveTextContent('D')
    expect(grafico).toHaveTextContent('386,90') // o maior valor escrito em cima
    const paga = within(j).getByRole('region', { name: 'Como paga' })
    expect(within(paga).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Pix48%', 'Crédito22%', 'Dinheiro16%', 'Débito10%', 'Crédito do cliente4%'])
  })

  it('CL-02 · cliente sem compras: zeros, "—" em "compra a cada" e mensagem de período vazio', async () => {
    abrir({ clienteId: 'c-novo', nome: 'Bruno Cavalcanti' })
    const j = await janela()
    expect(await within(j).findByText('Nenhuma compra neste período')).toBeInTheDocument()
    const topo = within(j).getByLabelText('Resumo')
    expect(topo).toHaveTextContent('Compra a cada—')
    expect(topo).toHaveTextContent('Última compra—')
    const cadastro = within(j).getByRole('region', { name: 'Cadastro' })
    await waitFor(() => expect(cadastro).toHaveTextContent('Nascimento—'))
    expect(within(j).getByRole('region', { name: 'Como paga' })).toHaveTextContent('Nenhum pagamento ainda')
  })

  it('CL-02 · erro do banco aparece com "Tentar de novo", que chama de novo', async () => {
    rpc.historicoCliente.mockRejectedValueOnce(new ErroRpc('cliente_inexistente', 'Cliente não encontrado'))
    abrir()
    const j = await janela()
    expect(await within(j).findByText('Cliente não encontrado')).toBeInTheDocument()
    fireEvent.click(within(j).getByRole('button', { name: 'Tentar de novo' }))
    expect(await within(j).findByText('Novembro de 2026')).toBeInTheDocument()
    expect(within(j).queryByText('Cliente não encontrado')).toBeNull()
  })

  it('CL-02 · Esc e o botão Fechar chamam aoFechar', async () => {
    const { aoFechar } = abrir()
    const j = await janela()
    fireEvent.keyDown(j, { key: 'Escape' })
    expect(aoFechar).toHaveBeenCalledTimes(1)
    fireEvent.click(within(j).getByRole('button', { name: 'Fechar' }))
    expect(aoFechar).toHaveBeenCalledTimes(2)
  })

  it('CL-02 · ↓ e ↑ andam pelas compras; Enter abre os itens da que está com o foco', async () => {
    abrir()
    const j = await janela()
    const primeira = await within(j).findByRole('button', { name: 'Compra 001431' })
    primeira.focus()
    fireEvent.keyDown(primeira, { key: 'ArrowDown' })
    const segunda = within(j).getByRole('button', { name: 'Compra 001302' })
    expect(segunda).toHaveFocus()
    fireEvent.keyDown(segunda, { key: 'ArrowUp' })
    expect(primeira).toHaveFocus()
    fireEvent.keyDown(primeira, { key: 'End' })
    expect(within(j).getByRole('button', { name: 'Compra 000702' })).toHaveFocus()
  })

  it('CL-02 · fechada (aberta=false) não chama o banco nem desenha nada', () => {
    render(<HistoricoCliente aberta={false} clienteId="c-mariana" aoFechar={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rpc.historicoCliente).not.toHaveBeenCalled()
    expect(rpc.fichaCliente).not.toHaveBeenCalled()
  })

  it('CL-02 · o CPF só aparece no cadastro da lateral (cadastro vem da ficha)', async () => {
    abrir()
    const j = await janela()
    await within(j).findByText('123.456.789-09')
    expect(j.textContent).not.toContain(CPF_MARIANA)
  })
})

describe('D15 · formatos (CL-02)', () => {
  it('CL-02 · nomes de mês e inicial das barras', () => {
    expect(nomeDoMes('2026-11')).toBe('Novembro de 2026')
    expect(nomeDoMes('2026-03')).toBe('Março de 2026')
    expect(inicialDoMes('2025-12')).toBe('D')
    expect(inicialDoMes('2026-06')).toBe('J')
  })

  it('CL-02 · idade de hoje sai do que o banco devolve: faltando dias = completa − 1; hoje = completa', () => {
    expect(idadeDoCliente({ dias: 3, completa: 29 })).toBe(28)
    expect(idadeDoCliente({ dias: 0, completa: 29 })).toBe(29)
    expect(idadeDoCliente(null)).toBeNull()
    expect(nascimentoEIdade({ nascimento: '1997-11-27', aniversario: { dias: 3, completa: 29 } })).toBe('27/11/1997 · 28 anos')
    expect(nascimentoEIdade({ nascimento: '2025-01-10', aniversario: { dias: 5, completa: 2 } })).toBe('10/01/2025 · 1 ano')
    expect(nascimentoEIdade({ nascimento: null, aniversario: null })).toBe('—')
  })

  it('CL-02 · CPF e CNPJ com pontuação', () => {
    expect(documentoFormatado('12345678909')).toBe('123.456.789-09')
    expect(documentoFormatado('12345678000195')).toBe('12.345.678/0001-95')
    expect(documentoFormatado(null)).toBe('—')
  })

  it('CL-02 · pagamento resumido, itens e quantidade fracionada', () => {
    expect(pagamentoResumido('Pix + Dinheiro + Crédito do cliente')).toBe('Pix + 2')
    expect(pagamentoResumido('Pix')).toBe('Pix')
    expect(pagamentoResumido(null)).toBe('—')
    expect(textoItens({ itens: [{ codigo: 1, descricao: 'a', quantidade: 2, preco_unitario: 1, total: 2 }, { codigo: 2, descricao: 'b', quantidade: 1, preco_unitario: 1, total: 1 }] })).toBe('3 itens')
    expect(textoItens({ itens: [{ codigo: 1, descricao: 'a', quantidade: 1, preco_unitario: 1, total: 1 }] })).toBe('1 item')
    expect(quantidade(2)).toBe('2')
    expect(quantidade(1.5)).toBe('1,5')
  })

  it('CL-02 · busca: número com zeros vira número; texto fica como foi digitado; vazio não manda nada', () => {
    expect(buscaParaOBanco('001431')).toBe('1431')
    expect(buscaParaOBanco('66')).toBe('66')
    expect(buscaParaOBanco(' seda ')).toBe('seda')
    expect(buscaParaOBanco('  ')).toBeUndefined()
  })

  it('CL-02 · percentuais do Como paga somam o total pago', () => {
    const p = porcentagens(historicoFalso({ p_periodo: 'tudo' }).como_paga)
    expect(p.map((x) => x.pct)).toEqual([48, 22, 16, 10, 4])
    expect(porcentagens([])).toEqual([])
    expect(porcentagens([{ forma: 'Pix', valor: 0 }])).toEqual([{ forma: 'Pix', valor: 0, pct: 0 }])
  })
})
