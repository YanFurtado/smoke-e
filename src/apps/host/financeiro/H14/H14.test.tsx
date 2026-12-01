import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  extratoCliente: vi.fn(),
  parcelasCliente: vi.fn(),
  recibosCliente: vi.fn(),
  simularBaixa: vi.fn(),
  alterarLimitePrazo: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import { AUTORIZADORES_EXEMPLO, CLIENTE_ID, EXTRATO_EXEMPLO, RECIBOS_EXEMPLO, respostaParcelas, respostaSimulacao } from './exemplo'
import { comprasPorMes, dataHora, documentoFormatado, lerValor, lojaDaParcela, lojasDasParcelas, mensagemCobranca, resumoPrazo, situacaoParcela, situacaoRecibo, telefoneWhatsapp } from './regras'
import type { ExtratoCliente } from '@/lib/rpc'
import { reais } from '@/ui'
import { deixarRecado, limparRecado, pegarRecado } from './recado'
import rota from './rota'

const URL_FICHA = `/host/financeiro/receber/${CLIENTE_ID}`
const lista = { path: '/host/financeiro/receber', element: <h1>Lista de contas a receber</h1> }
const baixa = { path: '/host/financeiro/receber/:clienteId/baixa', element: <h1>Dar baixa aberta</h1> }
const abrir = (urls: string[] = [URL_FICHA]) => renderTela(rota, { url: urls, caminho: '/host/financeiro/receber/:clienteId', rotas: [lista, baixa] })

beforeEach(() => {
  limparRecado()
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.extratoCliente.mockResolvedValue(EXTRATO_EXEMPLO)
  rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a))
  rpc.recibosCliente.mockResolvedValue(RECIBOS_EXEMPLO)
  rpc.simularBaixa.mockImplementation(async (a: unknown) => respostaSimulacao(a))
  rpc.autorizadores.mockResolvedValue(AUTORIZADORES_EXEMPLO)
  rpc.autorizar.mockResolvedValue('token-1')
})

async function esperarFicha() {
  expect(await screen.findByRole('heading', { name: 'Rafael Coelho Nunes', level: 1 })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('region', { name: 'Resumo a prazo' })).toHaveTextContent('R$ 694,80'))
}

/** Texto do número do quadro de resumo (Limite, Em aberto, Vencido, Disponível), com espaço comum. */
const valorDo = (rotulo: string) =>
  (within(screen.getByRole('region', { name: 'Resumo a prazo' })).getByText(rotulo).nextElementSibling?.textContent ?? '').replace(/\u00a0/g, ' ')

/** O extrato do exemplo mais uma compra de outra loja (o extrato traz todas as lojas que o operador enxerga). */
function extratoComOutraLoja(): ExtratoCliente {
  return {
    ...EXTRATO_EXEMPLO,
    compras: [
      ...EXTRATO_EXEMPLO.compras,
      {
        loja_id: 'loja-pnz', venda_id: 'v-outra', tipo: 'dav', numero: 120, data: '2026-10-01T10:00:00-03:00', total: 400, cancelada: false, produtos: [],
        parcelas: [
          { titulo_id: 't-outra-1', loja_id: 'loja-pnz', parcela: 1, total_parcelas: 2, vencimento: '2026-11-19', valor: 100, principal_aberto: 100, situacao: 'aberto', dias_atraso: 5, multa: 2, juros: 0.17, total_hoje: 102.17 },
          { titulo_id: 't-outra-2', loja_id: 'loja-pnz', parcela: 2, total_parcelas: 2, vencimento: '2026-12-19', valor: 300, principal_aberto: 300, situacao: 'aberto', dias_atraso: 0, multa: 0, juros: 0, total_hoje: 300 },
        ],
      },
    ],
  }
}

describe('FI-01 · H14 Ficha do cliente a prazo', () => {
  test('FI-01 · cabeçalho: limite R$ 1.000,00, em aberto R$ 694,80, vencido R$ 310,00 e disponível R$ 305,20 (limite − em aberto)', async () => {
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 1.000,00')
    expect(valorDo('Em aberto')).toBe('R$ 694,80')
    expect(valorDo('Vencido')).toBe('R$ 310,00')
    expect(valorDo('Disponível')).toBe('R$ 305,20')
    expect(screen.getByText('CPF 987.654.321-00 · (87) 99102-7754')).toBeInTheDocument()
    for (const b of ['Cobrar no WhatsApp', 'Extrato', 'Limite e bloqueio']) expect(screen.getByRole('button', { name: new RegExp(b) })).toBeInTheDocument()
  })

  test('FI-01 · quem vê só uma loja lê "Nas lojas que você vê" no Disponível (a soma não alcança a outra loja)', async () => {
    abrir()
    await esperarFicha()
    const disponivel = within(screen.getByRole('region', { name: 'Resumo a prazo' })).getByText('Disponível').parentElement as HTMLElement
    expect(within(disponivel).getByText('Nas lojas que você vê')).toBeInTheDocument()
  })

  test('FI-01 · quem vê as duas lojas não leva a nota no Disponível', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    abrir()
    await esperarFicha()
    expect(screen.queryByText('Nas lojas que você vê')).toBeNull()
    expect(valorDo('Disponível')).toBe('R$ 305,20')
  })

  test('FI-01 · o cabeçalho usa as parcelas de todas as lojas (o limite vale para todas), não a lista da loja atual', async () => {
    // uma compra em outra loja: R$ 300,00 a vencer e R$ 100,00 vencida há 5 dias
    rpc.extratoCliente.mockResolvedValue(extratoComOutraLoja())
    abrir()
    await waitFor(() => expect(valorDo('Em aberto')).toBe('R$ 1.094,80'))
    expect(valorDo('Vencido')).toBe('R$ 410,00')
    expect(valorDo('Disponível')).toBe('R$ 0,00') // 1.000,00 − 1.094,80 não fica negativo
    expect(valorDo('Limite')).toBe('R$ 1.000,00')
  })

  test('FI-01 · cliente bloqueado para o prazo: Disponível R$ 0,00 mesmo com limite sobrando', async () => {
    rpc.extratoCliente.mockResolvedValue({ ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, bloqueado: true } })
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 1.000,00')
    expect(valorDo('Em aberto')).toBe('R$ 694,80')
    expect(valorDo('Disponível')).toBe('R$ 0,00')
    expect(screen.getByText('Bloqueado para o prazo')).toBeInTheDocument()
  })

  test('FI-01 · limite 0 = não compra a prazo: Disponível R$ 0,00', async () => {
    rpc.extratoCliente.mockResolvedValue({ ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, limite: 0 } })
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 0,00')
    expect(valorDo('Disponível')).toBe('R$ 0,00')
    expect(screen.getByText('Não compra a prazo')).toBeInTheDocument()
  })

  test('FI-01 · parcelas com multa e juros do banco; marcar as duas vencidas soma R$ 318,76 pelo simular_baixa', async () => {
    const { rotaAtual } = abrir()
    await esperarFicha()
    const grade = screen.getByRole('grid', { name: 'Parcelas' })
    const linha = within(grade).getByRole('row', { name: /004517/ })
    expect(linha).toHaveTextContent('37 dias')
    expect(linha).toHaveTextContent('2,20')
    expect(linha).toHaveTextContent('1,36')
    expect(linha).toHaveTextContent('113,56')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar parcela 2 de 3 da venda 004702' }))
    await waitFor(() => expect(screen.getByTestId('total-marcadas')).toHaveTextContent('R$ 318,76'))
    expect(screen.getByText('2 parcelas marcadas')).toBeInTheDocument()
    const ultima = rpc.simularBaixa.mock.calls.at(-1)?.[0] as { p_titulo_ids: string[] }
    expect(ultima.p_titulo_ids).toHaveLength(2)
    // Dar baixa abre a H15 com as parcelas marcadas na URL
    fireEvent.click(screen.getByRole('button', { name: /Dar baixa/ }))
    expect(await screen.findByRole('heading', { name: 'Dar baixa aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`${URL_FICHA}/baixa?p=${ultima.p_titulo_ids.join(',')}`)
  })

  test('FI-02 · Dar baixa sem a função "Dar baixa em parcelas" avisa e não sai da ficha', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver'], loja: LOJA_PNZ })
    abrir()
    await esperarFicha()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' }))
    fireEvent.click(await screen.findByRole('button', { name: /Dar baixa/ }))
    expect(screen.getByText('Sem permissão para dar baixa')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dar baixa aberta' })).toBeNull()
  })

  test('FI-02 · recado de outro cliente não aparece nesta ficha (e some, não fica esperando)', async () => {
    deixarRecado('00000000-0000-4000-8000-0000000009ff', { tom: 'positivo', titulo: 'Baixa feita. Recibo 0150' })
    abrir()
    await esperarFicha()
    expect(screen.queryByText('Baixa feita. Recibo 0150')).toBeNull()
    expect(pegarRecado('00000000-0000-4000-8000-0000000009ff')).toBeNull()
  })

  test('FI-02 · recado velho (mais de dois minutos) não aparece', () => {
    const agora = Date.now()
    deixarRecado(CLIENTE_ID, { tom: 'positivo', titulo: 'Baixa feita. Recibo 0150' })
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(agora + 3 * 60 * 1000)
    try {
      expect(pegarRecado(CLIENTE_ID)).toBeNull()
    } finally {
      relogio.mockRestore()
    }
  })

  test('FI-02 · voltando da baixa, a ficha mostra o recado do recibo uma vez só', async () => {
    deixarRecado(CLIENTE_ID, { tom: 'positivo', titulo: 'Baixa feita. Recibo 0144', texto: 'R$ 300,00 recebidos de Rafael Coelho Nunes' })
    abrir()
    await esperarFicha()
    expect(screen.getByText('Baixa feita. Recibo 0144')).toBeInTheDocument()
    expect(pegarRecado(CLIENTE_ID)).toBeNull()
  })

  test('FI-01 · cartão da parcela no celular mostra o tipo da venda (NFC-e ou DAV), não DAV fixo', async () => {
    // sem matchMedia em largura de computador: com os dois "não casam" o useTamanho devolve celular
    const antes = window.matchMedia
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
    try {
      rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a).map((p) => (p.venda_numero === 4517 ? { ...p, venda_tipo: 'nfce' } : p)))
      abrir()
      await esperarFicha()
      expect(screen.getByRole('option', { name: /Parcela 3 de 3 · NFC-e 004517/ })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: /Parcela 2 de 3 · DAV 004702/ })).toBeInTheDocument()
    } finally {
      window.matchMedia = antes
    }
  })

  test('FI-02 · parcela de outra loja não marca e a ficha avisa (loja_id da parcela)', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    rpc.parcelasCliente.mockImplementation(async (a: unknown) =>
      respostaParcelas(a).map((p) => ({ ...p, loja_id: p.venda_numero === 4517 ? LOJA_LEM.id : LOJA_PNZ.id })),
    )
    abrir()
    await esperarFicha()
    expect(screen.getByText('Uma parcela é da loja LEM')).toBeInTheDocument()
    const daOutra = screen.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' })
    expect(daOutra).toBeDisabled()
    expect(daOutra).toHaveAttribute('title', 'Parcela da outra loja: troque de loja para dar baixa nela')
    const daLoja = screen.getByRole('checkbox', { name: 'Marcar parcela 2 de 3 da venda 004702' })
    expect(daLoja).toBeEnabled()
    fireEvent.click(daLoja)
    await waitFor(() => expect(screen.getByTestId('total-marcadas')).toHaveTextContent('R$ 205,20'))
    // a baixa leva só a da loja atual
    fireEvent.click(screen.getByRole('button', { name: /Dar baixa/ }))
    await screen.findByRole('heading', { name: 'Dar baixa aberta' })
  })

  test('FI-02 · loja da compra no extrato vale quando parcelas_cliente ainda não traz loja_id', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    rpc.extratoCliente.mockResolvedValue({ ...EXTRATO_EXEMPLO, compras: EXTRATO_EXEMPLO.compras.map((c) => ({ ...c, loja_id: c.numero === 4988 ? LOJA_LEM.id : LOJA_PNZ.id })) })
    abrir()
    await esperarFicha()
    expect(screen.getByText('Uma parcela é da loja LEM')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Marcar parcela 1 de 1 da venda 004988' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Marcar parcela 3 de 3 da venda 004517' })).toBeEnabled()
  })

  test('FI-02 · quem vê as duas lojas e as parcelas vêm sem loja: aviso de uma loja só; quem vê uma loja não leva aviso', async () => {
    abrir()
    await esperarFicha()
    expect(screen.queryByText('Pode haver parcelas das duas lojas')).toBeNull()
    cleanup()
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    abrir()
    await esperarFicha()
    expect(screen.getByText('Pode haver parcelas das duas lojas')).toBeInTheDocument()
  })

  test('FI-01 · filtros Em aberto, Vencidas, Quitadas e Todas com a contagem do banco', async () => {
    abrir()
    await esperarFicha()
    const grupo = screen.getByRole('radiogroup', { name: 'Filtrar parcelas' })
    expect(within(grupo).getByRole('radio', { name: /Em aberto/ })).toHaveTextContent('4')
    expect(within(grupo).getByRole('radio', { name: /Vencidas/ })).toHaveTextContent('2')
    expect(within(grupo).getByRole('radio', { name: /Quitadas/ })).toHaveTextContent('3')
    expect(within(grupo).getByRole('radio', { name: /Todas/ })).toHaveTextContent('8')
    fireEvent.click(within(grupo).getByRole('radio', { name: /Vencidas/ }))
    expect(within(screen.getByRole('grid', { name: 'Parcelas' })).getAllByRole('row')).toHaveLength(3)
  })

  test('FI-01 · Esc volta para a lista de contas a receber', async () => {
    const { rotaAtual } = abrir(['/host/financeiro/receber', URL_FICHA])
    await esperarFicha()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(await screen.findByRole('heading', { name: 'Lista de contas a receber' })).toBeInTheDocument()
    expect(rotaAtual()).toBe('/host/financeiro/receber')
  })

  test('FI-01 · aba Compras a prazo: compras por mês, produtos e a compra cancelada marcada', async () => {
    abrir([`${URL_FICHA}?aba=compras`])
    await esperarFicha()
    const nov = screen.getByRole('region', { name: 'Novembro de 2026' })
    expect(within(nov).getByRole('article', { name: 'DAV 004931' })).toHaveTextContent('Compra cancelada')
    expect(within(nov).getByRole('article', { name: 'DAV 004988' })).toHaveTextContent('Kit presente Smoke House')
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['Novembro de 2026', 'Setembro de 2026', 'Agosto de 2026']),
    )
  })

  test('FI-01 · aba Pagamentos e recibos: recibo, forma, valor, quem deu baixa; Desfazer só no mesmo dia', async () => {
    abrir([`${URL_FICHA}?aba=recibos`])
    await esperarFicha()
    const tabela = screen.getByRole('grid', { name: 'Recibos' })
    const r143 = within(tabela).getByRole('row', { name: /0143/ })
    expect(r143).toHaveTextContent('24/11/2026 14:32')
    expect(r143).toHaveTextContent('PIX + Dinheiro')
    expect(r143).toHaveTextContent('300,00')
    expect(r143).toHaveTextContent('Substitui o 0142')
    expect(within(tabela).getByRole('row', { name: /^0142/ })).toHaveTextContent('Baixa desfeita')
    expect(screen.getByRole('button', { name: 'Desfazer a baixa do recibo 0143' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Desfazer a baixa do recibo 0128' })).toBeDisabled()
  })

  test('FI-01 · Limite e bloqueio: sem permissão pede a senha do administrador e repete com o token; limite abaixo do devido volta com aviso', async () => {
    rpc.alterarLimitePrazo
      .mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Precisa da senha do administrador', 'clientes.limite_prazo'))
      .mockResolvedValueOnce('Limite abaixo do que o cliente já deve (R$ 694,80)')
    abrir()
    await esperarFicha()
    fireEvent.click(screen.getByRole('button', { name: /Limite e bloqueio/ }))
    const janela = await screen.findByRole('dialog', { name: 'Limite e bloqueio · Rafael Coelho Nunes' })
    fireEvent.change(within(janela).getByLabelText('Limite a prazo'), { target: { value: '500,00' } })
    expect(within(janela).getByText('Limite abaixo do que o cliente já deve')).toBeInTheDocument()
    fireEvent.click(within(janela).getByRole('switch', { name: /Bloqueado para o prazo/ }))
    fireEvent.click(within(janela).getByRole('button', { name: /Salvar/ }))
    const senha = await screen.findByRole('dialog', { name: 'Senha do administrador' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Limite salvo com aviso')).toBeInTheDocument()
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'clientes.limite_prazo', p_autorizador_id: AUTORIZADORES_EXEMPLO[0].id, p_senha: '1234' }))
    expect(rpc.alterarLimitePrazo).toHaveBeenLastCalledWith({ p_cliente_id: CLIENTE_ID, p_limite: 500, p_bloqueado: true, p_token: 'token-1' })
  })

  test('FI-01 · erro ao carregar mostra o aviso e Tentar de novo', async () => {
    rpc.extratoCliente.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByText('Não foi possível carregar a ficha')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esperarFicha()
  })
})

describe('FI-01 · regras de apresentação da H14', () => {
  test('FI-01 · situação da parcela e do recibo', () => {
    expect(situacaoParcela('aberto', 37).rotulo).toBe('Vencida')
    expect(situacaoParcela('aberto', 0).rotulo).toBe('Em aberto')
    expect(situacaoParcela('quitado', 0).rotulo).toBe('Quitada')
    expect(situacaoParcela('aberto', 0, true).rotulo).toBe('Cancelada')
    expect(situacaoRecibo(RECIBOS_EXEMPLO[0]).rotulo).toBe('Substitui o 0142')
    expect(situacaoRecibo(RECIBOS_EXEMPLO[1]).rotulo).toBe('Baixa desfeita')
    expect(situacaoRecibo(RECIBOS_EXEMPLO[2]).rotulo).toBe('Válido')
  })

  test('FI-01 · hora do recibo no fuso da loja (21:00 de Recife já é outro dia em UTC)', () => {
    expect(dataHora('2026-12-02T00:30:00Z')).toBe('01/12/2026 21:30')
    expect(dataHora('2026-11-24T14:32:00-03:00')).toBe('24/11/2026 14:32')
    expect(comprasPorMes([{ ...EXTRATO_EXEMPLO.compras[0], data: '2026-09-01T01:00:00Z' }])[0].mes).toBe('Agosto de 2026')
  })

  test('FI-01 · documento, telefone do WhatsApp e limite digitado', () => {
    expect(documentoFormatado('11222333000181')).toBe('CNPJ 11.222.333/0001-81')
    expect(telefoneWhatsapp('(87) 99102-7754')).toBe('5587991027754')
    expect(telefoneWhatsapp('9910')).toBeNull()
    expect(lerValor('1.200,50')).toBe(1200.5)
    expect(lerValor('0')).toBe(0)
    expect(lerValor('-5')).toBeNull()
  })

  test('FI-01 · limite digitado: ponto decimal não vira milhar ("1200.50" = R$ 1.200,50, nunca R$ 120.050,00)', () => {
    expect(lerValor('1200.50')).toBe(1200.5)
    expect(lerValor('800.5')).toBe(800.5)
    expect(lerValor('1.200,50')).toBe(1200.5)
    expect(lerValor('1200')).toBe(1200)
    expect(lerValor('1.200')).toBe(1200) // grupo de 3 dígitos depois do ponto é milhar
    expect(lerValor('1200,5')).toBe(1200.5)
    expect(lerValor('R$ 1.500,00')).toBe(1500)
    expect(lerValor('')).toBeNull()
    expect(lerValor('abc')).toBeNull()
    expect(lerValor('12,345')).toBeNull() // 3 casas decimais não existem em reais
  })

  test('FI-01 · resumoPrazo: em aberto e vencido somam o principal aberto; encargos e parcelas pagas ou canceladas não entram', () => {
    const r = resumoPrazo(EXTRATO_EXEMPLO)
    expect(r).toEqual({ limite: 1000, em_aberto: 694.8, vencido: 310, bloqueado: false, disponivel: 305.2 })
    // numeric vindo como texto do PostgREST
    const texto = {
      ...EXTRATO_EXEMPLO,
      cliente: { ...EXTRATO_EXEMPLO.cliente, limite: '1000.00' as unknown as number },
      compras: EXTRATO_EXEMPLO.compras.map((c) => ({
        ...c,
        parcelas: c.parcelas.map((p) => ({ ...p, principal_aberto: String(p.principal_aberto) as unknown as number, dias_atraso: String(p.dias_atraso) as unknown as number })),
      })),
    }
    expect(resumoPrazo(texto)).toEqual(r)
  })

  test('FI-01 · resumoPrazo: disponível nunca negativo; bloqueado e limite 0 dão 0', () => {
    expect(resumoPrazo({ ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, limite: 500 } }).disponivel).toBe(0)
    expect(resumoPrazo({ ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, bloqueado: true } }).disponivel).toBe(0)
    expect(resumoPrazo({ ...EXTRATO_EXEMPLO, cliente: { ...EXTRATO_EXEMPLO.cliente, limite: 0 } }).disponivel).toBe(0)
    expect(resumoPrazo({ ...EXTRATO_EXEMPLO, compras: [] }).disponivel).toBe(1000)
  })

  test('FI-02 · loja da parcela: loja_id da parcela primeiro, depois a da compra no extrato, senão desconhecida', () => {
    const [p] = respostaParcelas({ p_filtro: 'vencidas' })
    expect(lojaDaParcela(p)).toBeNull()
    expect(lojaDaParcela({ ...p, loja_id: 'loja-a' } as typeof p)).toBe('loja-a')
    const extrato = { ...EXTRATO_EXEMPLO, compras: EXTRATO_EXEMPLO.compras.map((c) => ({ ...c, loja_id: 'loja-b' })) } as unknown as typeof EXTRATO_EXEMPLO
    expect(lojaDaParcela(p, extrato)).toBe('loja-b')
    expect(lojaDaParcela({ ...p, loja_id: 'loja-a' } as typeof p, extrato)).toBe('loja-a')
  })

  test('FI-02 · lojasDasParcelas separa as de outra loja e marca quando falta a loja', () => {
    const abertas = respostaParcelas({ p_filtro: 'aberto' })
    const mistas = abertas.map((p, i) => ({ ...p, loja_id: i % 2 === 0 ? 'pnz' : 'lem' }) as typeof p)
    const r = lojasDasParcelas(mistas, null, 'pnz')
    expect([...r.deOutraLoja]).toEqual(mistas.filter((_, i) => i % 2 === 1).map((p) => p.titulo_id))
    expect(r.outrasLojas).toEqual(['lem'])
    expect(r.desconhecida).toBe(false)
    expect(lojasDasParcelas(abertas, null, 'pnz')).toMatchObject({ outrasLojas: [], desconhecida: true })
    expect(lojasDasParcelas(abertas, null, 'pnz').deOutraLoja.size).toBe(0)
  })

  test('FI-01 · cobrança: vencidas com o total de hoje do banco; sem vencida, lembrete do próximo vencimento', () => {
    const m = mensagemCobranca(EXTRATO_EXEMPLO, 'Smoke House PNZ', (n) => reais(n)).replace(/\u00a0/g, ' ')
    expect(m).toContain('Olá, Rafael. Aqui é da Smoke House PNZ.')
    expect(m).toContain('Parcela 3 de 3 do DAV 004517, venceu em 18/10/2026: R$ 113,56 hoje')
    expect(m).toContain('Parcela 2 de 3 do DAV 004702, venceu em 06/11/2026: R$ 205,20 hoje')
    expect(m).toContain('Total hoje, com multa e juros: R$ 318,76')
    const emDia = {
      ...EXTRATO_EXEMPLO,
      compras: EXTRATO_EXEMPLO.compras.map((c) => ({ ...c, parcelas: c.parcelas.map((p) => ({ ...p, dias_atraso: 0, total_hoje: p.situacao === 'aberto' ? p.principal_aberto : 0 })) })),
    }
    expect(mensagemCobranca(emDia, 'Smoke House PNZ', (n) => reais(n)).replace(/\u00a0/g, ' ')).toContain('Lembrete: a parcela 3 de 3 do DAV 004517 vence em 18/10/2026, no valor de R$ 110,00.')
  })
})
