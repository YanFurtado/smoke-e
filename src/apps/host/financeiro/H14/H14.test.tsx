import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  extratoCliente: vi.fn(),
  fichaPrazo: vi.fn(),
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
import { AUTORIZADORES_EXEMPLO, CLIENTE_ID, EXTRATO_EXEMPLO, FICHA_PRAZO_EXEMPLO, RECIBOS_EXEMPLO, respostaParcelas, respostaSimulacao } from './exemplo'
import { comprasPorMes, dataHora, documentoFormatado, lerFichaPrazo, lerValor, lojasDasParcelas, mensagemCobranca, situacaoParcela, situacaoRecibo, telefoneWhatsapp } from './regras'
import { reais } from '@/ui'
import { deixarRecado, limparRecado, pegarRecado } from './recado'
import rota from './rota'

const URL_FICHA = `/host/financeiro/receber/${CLIENTE_ID}`
const lista = { path: '/host/financeiro/receber', element: <h1>Lista de contas a receber</h1> }
const baixa = { path: '/host/financeiro/receber/:clienteId/baixa', element: <h1>Dar baixa aberta</h1> }
const recibo = { path: '/host/financeiro/receber/:clienteId/recibo/:reciboId', element: <h1>Recibo aberto</h1> }
const abrir = (urls: string[] = [URL_FICHA]) => renderTela(rota, { url: urls, caminho: '/host/financeiro/receber/:clienteId', rotas: [lista, baixa, recibo] })

beforeEach(() => {
  limparRecado()
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.extratoCliente.mockResolvedValue(EXTRATO_EXEMPLO)
  rpc.fichaPrazo.mockResolvedValue(FICHA_PRAZO_EXEMPLO)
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

describe('FI-01 · H14 Ficha do cliente a prazo', () => {
  test('FI-01 · cabeçalho: limite R$ 1.000,00, em aberto R$ 694,80, vencido R$ 310,00 e disponível R$ 305,20, todos da ficha_prazo', async () => {
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 1.000,00')
    expect(valorDo('Em aberto')).toBe('R$ 694,80')
    expect(valorDo('Vencido')).toBe('R$ 310,00')
    expect(valorDo('Disponível')).toBe('R$ 305,20')
    expect(rpc.fichaPrazo).toHaveBeenCalledWith({ p_cliente_id: CLIENTE_ID })
    expect(screen.getByText('CPF 987.654.321-00 · (87) 99102-7754')).toBeInTheDocument()
    for (const b of ['Cobrar no WhatsApp', 'Extrato', 'Limite e bloqueio']) expect(screen.getByRole('button', { name: new RegExp(b) })).toBeInTheDocument()
  })

  test('FI-01 · a tela só mostra o que a ficha_prazo calculou (todas as lojas): números do servidor, nenhuma conta na tela', async () => {
    // valores que não batem com as parcelas do extrato nem com limite − em aberto: se a tela refizesse a conta, apareceriam outros
    rpc.fichaPrazo.mockResolvedValue({ ...FICHA_PRAZO_EXEMPLO, limite: '2000.00', em_aberto: '1094.80', vencido: '410', disponivel: '123.45' })
    abrir()
    await waitFor(() => expect(valorDo('Em aberto')).toBe('R$ 1.094,80'))
    expect(valorDo('Limite')).toBe('R$ 2.000,00')
    expect(valorDo('Vencido')).toBe('R$ 410,00')
    expect(valorDo('Disponível')).toBe('R$ 123,45')
  })

  test('FI-01 · cliente bloqueado para o prazo: Disponível vem R$ 0,00 do servidor e o Limite avisa', async () => {
    rpc.fichaPrazo.mockResolvedValue({ ...FICHA_PRAZO_EXEMPLO, bloqueado_prazo: true, bloqueado: true, disponivel: 0, situacao: 'bloqueado' })
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 1.000,00')
    expect(valorDo('Em aberto')).toBe('R$ 694,80')
    expect(valorDo('Disponível')).toBe('R$ 0,00')
    expect(screen.getByText('Bloqueado para o prazo')).toBeInTheDocument()
  })

  test('FI-01 · vendas bloqueadas (fale com o gerente) aparece no Limite', async () => {
    rpc.fichaPrazo.mockResolvedValue({ ...FICHA_PRAZO_EXEMPLO, bloqueado_vendas: true, bloqueado: true, disponivel: 0 })
    abrir()
    await esperarFicha()
    expect(screen.getByText('Vendas bloqueadas')).toBeInTheDocument()
    expect(valorDo('Disponível')).toBe('R$ 0,00')
  })

  test('FI-01 · limite 0 = não compra a prazo: Disponível R$ 0,00', async () => {
    rpc.fichaPrazo.mockResolvedValue({ ...FICHA_PRAZO_EXEMPLO, limite: 0, disponivel: 0 })
    abrir()
    await esperarFicha()
    expect(valorDo('Limite')).toBe('R$ 0,00')
    expect(valorDo('Disponível')).toBe('R$ 0,00')
    expect(screen.getByText('Não compra a prazo')).toBeInTheDocument()
  })

  test('FI-01 · sem a ficha_prazo a ficha não abre (erro com Tentar de novo)', async () => {
    rpc.fichaPrazo.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByText('Não foi possível carregar a ficha')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esperarFicha()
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

  test('FI-03 · Recibo da aba abre a H16', async () => {
    const { rotaAtual } = abrir([`${URL_FICHA}?aba=recibos`])
    await esperarFicha()
    fireEvent.click(screen.getByRole('button', { name: 'Recibo 0143' }))
    expect(await screen.findByRole('heading', { name: 'Recibo aberto' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`${URL_FICHA}/recibo/r143`)
  })

  test('FI-03 · Desfazer a baixa do recibo da aba leva ao recibo com ?desfazer=1', async () => {
    const { rotaAtual } = abrir([`${URL_FICHA}?aba=recibos`])
    await esperarFicha()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer a baixa do recibo 0143' }))
    expect(await screen.findByRole('heading', { name: 'Recibo aberto' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`${URL_FICHA}/recibo/r143?desfazer=1`)
  })

  test('FI-03 · botão Extrato abre a janela com o total em aberto hoje do servidor e as três saídas', async () => {
    abrir()
    await esperarFicha()
    fireEvent.click(screen.getByRole('button', { name: /Extrato/ }))
    const janela = await screen.findByRole('dialog', { name: 'Extrato · Rafael Coelho Nunes' })
    expect(within(janela).getByTestId('extrato-total').textContent?.replace(/\u00a0/g, ' ')).toBe('R$ 703,56')
    for (const b of ['WhatsApp', 'PDF', 'Imprimir']) expect(within(janela).getByRole('button', { name: new RegExp(b) })).toBeInTheDocument()
    expect(screen.queryByText(/entram numa próxima etapa/)).toBeNull()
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

  test('FI-01 · lerFichaPrazo: aceita numeric como texto e separa bloqueio a prazo de vendas bloqueadas', () => {
    expect(lerFichaPrazo(FICHA_PRAZO_EXEMPLO)).toEqual({ limite: 1000, em_aberto: 694.8, vencido: 310, bloqueadoPrazo: false, bloqueadoVendas: false, disponivel: 305.2 })
    const texto = { ...FICHA_PRAZO_EXEMPLO, limite: '1000.00', em_aberto: '694.80', vencido: '310.00', disponivel: '305.20', bloqueado_prazo: true } as unknown as typeof FICHA_PRAZO_EXEMPLO
    expect(lerFichaPrazo(texto)).toEqual({ limite: 1000, em_aberto: 694.8, vencido: 310, bloqueadoPrazo: true, bloqueadoVendas: false, disponivel: 305.2 })
  })

  test('FI-02 · lojasDasParcelas separa as parcelas em aberto de outra loja (loja_id do banco)', () => {
    const abertas = respostaParcelas({ p_filtro: 'aberto' })
    const mistas = abertas.map((p, i) => ({ ...p, loja_id: i % 2 === 0 ? 'pnz' : 'lem' }))
    const r = lojasDasParcelas(mistas, 'pnz')
    expect([...r.deOutraLoja]).toEqual(mistas.filter((_, i) => i % 2 === 1).map((p) => p.titulo_id))
    expect(r.outrasLojas).toEqual(['lem'])
    expect(lojasDasParcelas(mistas, 'lem').outrasLojas).toEqual(['pnz'])
    expect(lojasDasParcelas(abertas.map((p) => ({ ...p, loja_id: 'pnz' })), 'pnz').deOutraLoja.size).toBe(0)
    // parcela já quitada não conta
    expect(lojasDasParcelas(mistas.map((p) => ({ ...p, situacao: 'quitado' })), 'pnz').deOutraLoja.size).toBe(0)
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
