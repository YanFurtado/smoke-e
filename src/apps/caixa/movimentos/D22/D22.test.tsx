import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { comoTexto } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { montarComprovanteFechamento } from './comprovante'
import { valorDoSistema } from './Divergencia'
import { AGORA, FORMAS, resumoExemplo, TERMINAL_INFO } from './exemplo'
import rota from './rota'
import Fechamento from './Tela'

const m = vi.hoisted(() => ({
  situacao: { situacao: 'aberto', info: null as unknown, caixa: null as unknown, erro: null as string | null },
  recarregarSituacao: vi.fn(async () => {}),
  lerResumo: vi.fn(),
  lerVendasAbertas: vi.fn(),
  lerFechamentoCego: vi.fn(),
  fechar: vi.fn(),
  lancar: vi.fn(),
  imprimir: vi.fn(),
}))

vi.mock('@/apps/caixa/movimentos/D01', () => ({
  useSituacaoCaixa: () => ({ ...m.situacao, ultimoFechado: null, recarregar: async () => {} }),
  recarregarSituacaoCaixa: m.recarregarSituacao,
}))
vi.mock('./banco', () => ({
  lerResumo: m.lerResumo,
  lerVendasAbertas: m.lerVendasAbertas,
  lerFechamentoCego: m.lerFechamentoCego,
  fechar: m.fechar,
  lancar: m.lancar,
}))
vi.mock('@/lib/dispositivos', async (original) => ({
  ...(await original<typeof import('@/lib/dispositivos')>()),
  imprimir: m.imprimir,
}))

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar(hora = AGORA) {
  return render(
    <MemoryRouter initialEntries={['/caixa/fechamento']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(hora))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="fechamento" element={<Fechamento />} />
          <Route path="abrir" element={<p>Abrir caixa (D01)</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const cabecalho = () => screen.findByText('Caixa de Arthur · aberto às 07:58 · 24/11/2026')

beforeEach(() => {
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.fechar', 'caixa.divergencia', 'caixa.vender'] })
  m.situacao = { situacao: 'aberto', info: TERMINAL_INFO, caixa: TERMINAL_INFO.caixa, erro: null }
  m.lerResumo.mockReset().mockResolvedValue(resumoExemplo())
  m.lerVendasAbertas.mockReset().mockResolvedValue([])
  m.lerFechamentoCego.mockReset().mockResolvedValue(false)
  m.fechar.mockReset()
  m.lancar.mockReset()
  m.imprimir.mockReset().mockResolvedValue({ saida: 'navegador' })
  m.recarregarSituacao.mockClear()
})
afterEach(() => reiniciarSessaoTeste())

describe('D22 · Fechamento de caixa', () => {
  it('rota: /caixa/fechamento, código D22, permissão caixa.fechar', () => {
    expect(rota).toMatchObject({ codigo: 'D22', app: 'caixa', caminho: 'fechamento', titulo: 'Fechamento de caixa', permissao: 'caixa.fechar' })
  })

  it('CX-06 · valores puxados do sistema (resumo_caixa daquele caixa): total, DAV, NFC-e, gaveta e por forma', async () => {
    montar()
    await cabecalho()
    expect(m.lerResumo).toHaveBeenCalledWith('cx-1')
    expect(screen.getAllByText('R$ 6.361,70').length).toBeGreaterThan(0)
    expect(screen.getByText('R$ 4.806,70')).toBeInTheDocument()
    expect(screen.getByText('38 vendas · 1 cancelado (R$ 45,00)')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.939,00')).toBeInTheDocument()
    expect(screen.getByText('14 notas')).toBeInTheDocument()
    const formas = screen.getByRole('region', { name: 'Recebido por forma de pagamento' })
    expect(within(formas).getByText('PRAZO (líquido)')).toBeInTheDocument()
    expect(within(formas).getByText('280,35')).toBeInTheDocument()
    const mov = screen.getByRole('region', { name: 'Movimentos do caixa' })
    expect(within(mov).getByText('-800,00')).toBeInTheDocument()
    expect(within(mov).getByText('734,50')).toBeInTheDocument()
  })

  it('CX-06 · PRAZO: vendido e abatido ficam embaixo da própria linha do PRAZO, não no cartão da gaveta', async () => {
    montar()
    await cabecalho()
    const formas = screen.getByRole('region', { name: 'Recebido por forma de pagamento' })
    expect(within(formas).getByText('PRAZO (líquido)')).toBeInTheDocument()
    expect(within(formas).getByText('Vendido a prazo')).toBeInTheDocument()
    expect(within(formas).getByText('324,00')).toBeInTheDocument()
    expect(within(formas).getByText('Abatido')).toBeInTheDocument()
    expect(within(formas).getByText('-43,65')).toBeInTheDocument()
    const mov = screen.getByRole('region', { name: 'Movimentos do caixa' })
    expect(within(mov).queryByText(/Abatido/)).not.toBeInTheDocument() // o cartão da gaveta só tem o que mexe no dinheiro
    expect(within(mov).queryByText(/cancelad/i)).not.toBeInTheDocument()
  })

  it('CX-06 · cancelados no quadro do DAV (quantidade e valor) e as NFC-e canceladas no quadro da NFC-e', async () => {
    m.lerResumo.mockResolvedValue(resumoExemplo({ nfce_canceladas: 2, davs_sem_nota: 3 }))
    montar()
    await cabecalho()
    expect(screen.getByText('38 vendas · 3 sem NFC-e · 1 cancelado (R$ 45,00)')).toBeInTheDocument()
    expect(screen.getByText('14 notas · 2 canceladas')).toBeInTheDocument()
  })

  it('CX-06 · sem cancelamento, os quadros ficam como eram; um cancelado só no singular', async () => {
    m.lerResumo.mockResolvedValue(resumoExemplo({ davs_cancelados: 0, davs_cancelados_valor: 0, nfce_canceladas: 1 }))
    montar()
    await cabecalho()
    expect(screen.getByText('38 vendas')).toBeInTheDocument()
    expect(screen.getByText('14 notas · 1 cancelada')).toBeInTheDocument()
  })

  it('CX-06 · servidor antigo (sem os campos novos): quadros e cartões sem as linhas novas', async () => {
    m.lerResumo.mockResolvedValue(resumoExemplo({ davs_cancelados: undefined, davs_cancelados_valor: undefined, nfce_canceladas: undefined, prazo_bruto: undefined, prazo_abatido: undefined }))
    montar()
    await cabecalho()
    expect(screen.getByText('38 vendas')).toBeInTheDocument()
    expect(screen.getByText('14 notas')).toBeInTheDocument()
    expect(screen.queryByText('Vendido a prazo')).not.toBeInTheDocument()
  })

  it('CX-06 · cancelados e PRAZO abatido saem também no comprovante', async () => {
    montar()
    await cabecalho()
    const bobina = screen.getByRole('document', { name: 'Comprovante de fechamento' })
    expect(within(bobina).getByText(/Cancelados 1/)).toBeInTheDocument()
  })

  it('CX-06 · só pelo DAV: Fechar caixa pergunta "Fechar o caixa de Arthur?" com o total e fecha pelo servidor', async () => {
    m.fechar.mockResolvedValue(resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }))
    montar()
    await cabecalho()
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    const sn = await screen.findByRole('dialog')
    expect(within(sn).getByText('Fechar o caixa de Arthur?')).toBeInTheDocument()
    expect(within(sn).getByText('Total recebido R$ 6.361,70, já sem as devoluções.')).toBeInTheDocument()
    fireEvent.click(within(sn).getByRole('button', { name: /Fechar caixa/ }))
    expect(await screen.findByText(/Fechado às 18:12 de 24\/11\/2026/)).toBeInTheDocument()
    expect(m.fechar).toHaveBeenCalledWith('cx-1', undefined)
    expect(m.recarregarSituacao).toHaveBeenCalledWith(TERMINAL_01.id)
    expect(screen.getAllByRole('button', { name: 'Imprimir comprovante' }).length).toBeGreaterThan(0)
  })

  it('CX-06 · Não na confirmação não fecha', async () => {
    montar()
    await cabecalho()
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    const sn = await screen.findByRole('dialog')
    fireEvent.click(within(sn).getByRole('button', { name: /Não/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(m.fechar).not.toHaveBeenCalled()
  })

  it('CX-06 · venda aberta bloqueia: aviso "Há venda em andamento" e botão desligado', async () => {
    m.lerResumo.mockResolvedValue(resumoExemplo({ vendas_abertas: 1 }))
    m.lerVendasAbertas.mockResolvedValue([{ tipo: 'nfce', posicao: 1, qtdItens: 2 }])
    montar()
    expect(await screen.findByText('Há venda em andamento')).toBeInTheDocument()
    expect(await screen.findByText('Venda 1 do NFC-e está aberta')).toBeInTheDocument()
    for (const b of screen.getAllByRole('button', { name: 'Fechar caixa' })) expect(b).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Ir para a venda' }))
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
  })

  it('CX-06 · a recusa "Há venda em andamento" do servidor também bloqueia (venda aberta depois da leitura)', async () => {
    m.fechar.mockRejectedValue(new ErroRpc('venda_em_andamento', 'Há venda em andamento'))
    montar()
    await cabecalho()
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Fechar caixa/ }))
    expect(await screen.findByText('Há venda em andamento')).toBeInTheDocument()
  })

  it('CX-06 · fechamento cego ligado: digita o que contou em cada forma e manda ao servidor, sem mostrar os valores', async () => {
    m.lerFechamentoCego.mockResolvedValue(true)
    m.fechar.mockResolvedValue(resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }))
    montar()
    expect(await screen.findByText('Fechamento cego · digite o que contou')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Recebido por forma de pagamento' })).not.toBeInTheDocument()
    expect(screen.queryByRole('document', { name: 'Comprovante de fechamento' })).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    expect(await screen.findByText('Informe o que contou em cada forma')).toBeInTheDocument()
    const valores: Record<string, string> = { Dinheiro: '1259,5', Pix: '2016', Débito: '1142,80', Crédito: '1968,4', 'Crédito do cliente': '60', 'PRAZO (líquido)': '280,35' }
    for (const [rotulo, v] of Object.entries(valores)) fireEvent.change(screen.getByLabelText(rotulo), { target: { value: v } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Fechar caixa/ }))
    await waitFor(() => expect(m.fechar).toHaveBeenCalled())
    expect(m.fechar.mock.calls[0][1]).toEqual({
      [FORMAS.dinheiro]: 1259.5,
      [FORMAS.pix]: 2016,
      [FORMAS.debito]: 1142.8,
      [FORMAS.credito]: 1968.4,
      [FORMAS.credito_cliente]: 60,
      [FORMAS.prazo]: 280.35,
    })
  })

  it('CX-06 · divergência: forma, sistema, valor contado, diferença, motivo e observação; quem e quando vêm do banco', async () => {
    m.lancar.mockResolvedValue('div-1')
    montar()
    await cabecalho()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Divergência' }))
    expect(screen.getByLabelText('Sistema')).toHaveValue('734,50') // dinheiro compara com a gaveta
    fireEvent.change(screen.getByLabelText('Valor contado'), { target: { value: '729,50' } })
    expect(screen.getByLabelText('Diferença')).toHaveTextContent('-5,00')
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'Conferido com a Carla' } })
    m.lerResumo.mockResolvedValue(
      resumoExemplo({
        divergencias: [
          { id: 'div-1', forma_id: FORMAS.dinheiro, forma: 'Dinheiro', valor_sistema: 734.5, valor_contado: 729.5, diferenca: -5, motivo: 'Troco dado a mais', observacao: 'Conferido com a Carla', usuario: 'Arthur', criado_em: AGORA },
        ],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Lançar divergência' }))
    expect(await screen.findByText('Lançada por Arthur às 18:05')).toBeInTheDocument()
    expect(m.lancar).toHaveBeenCalledWith('cx-1', { formaId: FORMAS.dinheiro, valorContado: 729.5, motivo: 'Troco dado a mais', observacao: 'Conferido com a Carla' })
    // sai no comprovante
    const bobina = screen.getByRole('document', { name: 'Comprovante de fechamento' })
    expect(within(bobina).getByText('DIVERGÊNCIA')).toBeInTheDocument()
  })

  it('CX-06 · divergência preenchida e não lançada é gravada antes de fechar', async () => {
    m.lancar.mockResolvedValue('div-1')
    m.fechar.mockResolvedValue(resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }))
    montar()
    await cabecalho()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Divergência' }))
    fireEvent.change(screen.getByLabelText('Valor contado'), { target: { value: '730' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar caixa' })[0])
    await waitFor(() => expect(m.lancar).toHaveBeenCalled())
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Fechar caixa/ }))
    await waitFor(() => expect(m.fechar).toHaveBeenCalled())
    expect(m.lancar.mock.invocationCallOrder[0]).toBeLessThan(m.fechar.mock.invocationCallOrder[0])
  })

  it('CX-06 · sem permissão o banco recusa a divergência e a mensagem aparece', async () => {
    m.lancar.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    montar()
    await cabecalho()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Divergência' }))
    fireEvent.change(screen.getByLabelText('Valor contado'), { target: { value: '730' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lançar divergência' }))
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  it('CX-06 · aviso a partir das 23:30 (hora do servidor), não antes', async () => {
    const { unmount } = montar('2026-11-24T23:29:00-03:00')
    await cabecalho()
    await act(async () => {})
    expect(screen.queryByText('Este caixa fecha sozinho à meia-noite')).not.toBeInTheDocument()
    unmount()
    montar('2026-11-24T23:34:00-03:00')
    expect(await screen.findByText('Este caixa fecha sozinho à meia-noite')).toBeInTheDocument()
    expect(screen.getByText('São 23:34 · fecha com a hora 23:59 de 24/11/2026')).toBeInTheDocument()
  })

  it('CX-06 · fechado sozinho à meia-noite (job): a tela mostra o fechamento automático', async () => {
    montar()
    await cabecalho()
    m.lerResumo.mockResolvedValue(resumoExemplo({ fechado_em: '2026-11-24T23:59:00-03:00', fechado_automaticamente: true }))
    m.situacao = { situacao: 'fechado', info: TERMINAL_INFO, caixa: null, erro: null }
    // a situação muda pelo tempo real do D01; aqui, re-render com a nova situação
    fireEvent(document, new Event('visibilitychange'))
    expect(await screen.findByText('Caixa fechado sozinho à meia-noite')).toBeInTheDocument()
  })

  it('CX-06 · Imprimir manda o comprovante para a impressora; falha oferece imprimir de novo', async () => {
    m.imprimir.mockRejectedValueOnce(new Error('Impressora sem papel'))
    montar()
    await cabecalho()
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }))
    expect(await screen.findByText('Impressora sem papel')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir de novo' }))
    await waitFor(() => expect(m.imprimir).toHaveBeenCalledTimes(2))
    expect(comoTexto(m.imprimir.mock.calls[1][0])).toContain('TOTAL RECEBIDO')
  })

  it('caixa fechado no terminal: avisa e leva ao Abrir caixa', async () => {
    m.situacao = { situacao: 'fechado', info: TERMINAL_INFO, caixa: null, erro: null }
    montar()
    expect(await screen.findByText('O caixa deste terminal está fechado')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir caixa' }))
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/abrir'))
  })

  it('Esc volta para a venda', async () => {
    montar()
    await cabecalho()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
  })
})

describe('D22 · comprovante de fechamento', () => {
  it('CX-06 · seções DAV, NFC-e, Totalizadores, Recebido de clientes, Sangrias e suprimentos, Gaveta; Divergência só quando houver', () => {
    const t = comoTexto(montarComprovanteFechamento(resumoExemplo({ fechado_em: '2026-11-24T18:12:00-03:00' }), { fantasia: 'Smoke House Tabacaria' }))
    const texto = t.split('\n')
    for (const s of ['SMOKE HOUSE TABACARIA', 'FECHAMENTO DE CAIXA', 'DAV', 'NFC-e', 'TOTALIZADORES', 'TOTAL RECEBIDO', 'RECEBIDO DE CLIENTES', 'SANGRIAS E SUPRIMENTOS', 'GAVETA', 'Dinheiro na gaveta']) {
      expect(t).toContain(s)
    }
    expect(t).not.toContain('DIVERGÊNCIA')
    expect(t).toMatch(/Fechamento\s+24\/11\/2026 18:12/)
    expect(t).toMatch(/PRAZO \(líquido\)\s+280,35/)
    expect(texto.every((l) => l.length <= 48)).toBe(true)
  })

  it('CX-06 · divergência no comprovante com forma, contado, diferença, motivo, quem e quando', () => {
    const r = resumoExemplo({
      divergencias: [
        { id: 'd', forma_id: FORMAS.dinheiro, forma: 'Dinheiro', valor_sistema: 734.5, valor_contado: 729.5, diferenca: -5, motivo: 'Troco dado a mais', observacao: null, usuario: 'Arthur', criado_em: AGORA },
      ],
    })
    const t = comoTexto(montarComprovanteFechamento(r, { fantasia: 'Smoke House' }))
    expect(t).toContain('DIVERGÊNCIA')
    expect(t).toMatch(/Dinheiro contado\s+729,50/)
    expect(t).toMatch(/Diferença\s+-5,00/)
    expect(t).toContain('Motivo: Troco dado a mais')
    expect(t).toContain('Arthur · 24/11/2026 18:05')
  })

  it('CX-06 · cancelados (DAV e NFC-e) e PRAZO vendido/abatido/líquido saem no comprovante', () => {
    const t = comoTexto(montarComprovanteFechamento(resumoExemplo({ nfce_canceladas: 2 }), { fantasia: 'x' }))
    expect(t).toMatch(/Vendas 38\s+4\.806,70/)
    expect(t).toMatch(/Cancelados 1\s+45,00/)
    expect(t).toMatch(/Canceladas\s+2/)
    expect(t).toMatch(/PRAZO \(líquido\)\s+280,35/)
    expect(t).toMatch(/Vendido\s+324,00/)
    expect(t).toMatch(/Abatido\s+-43,65/)
    // vendido − abatido = líquido (o que o servidor manda fecha com o que sai no cupom)
    expect(324 - 43.65).toBeCloseTo(280.35, 2)
    expect(t.split('\n').every((l) => l.length <= 48)).toBe(true)
  })

  it('CX-06 · sem cancelamento nem abatimento, as linhas novas não saem (servidor antigo ou caixa limpo)', () => {
    const limpo = resumoExemplo({ davs_cancelados: 0, davs_cancelados_valor: 0, nfce_canceladas: 0, prazo_bruto: 280.35, prazo_abatido: 0 })
    const t = comoTexto(montarComprovanteFechamento(limpo, { fantasia: 'x' }))
    expect(t).not.toMatch(/Cancelados|Canceladas|Abatido/)
    expect(t).not.toMatch(/\n\s+Vendido\s/)
    const antigo = resumoExemplo({ davs_cancelados: undefined, davs_cancelados_valor: undefined, nfce_canceladas: undefined, prazo_bruto: undefined, prazo_abatido: undefined })
    expect(comoTexto(montarComprovanteFechamento(antigo, { fantasia: 'x' }))).not.toMatch(/Cancelados|Canceladas|Abatido/)
  })

  it('P13 · crédito do cliente aparece por forma; a gaveta é a do servidor', () => {
    const r = resumoExemplo()
    expect(valorDoSistema(r, FORMAS.dinheiro)).toBe(734.5)
    expect(valorDoSistema(r, FORMAS.credito_cliente)).toBe(60)
    expect(comoTexto(montarComprovanteFechamento(r, { fantasia: 'x' }))).toMatch(/Crédito do cliente\s+60,00/)
  })
})
