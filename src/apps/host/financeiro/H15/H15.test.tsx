import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  extratoCliente: vi.fn(),
  parcelasCliente: vi.fn(),
  formasPagamentoCaixa: vi.fn(),
  simularBaixa: vi.fn(),
  darBaixa: vi.fn(),
  recibo: vi.fn(),
  recibosCliente: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_LEM, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import { AUTORIZADORES_EXEMPLO, RECIBOS_EXEMPLO, respostaParcelas } from '../H14/exemplo'
import { limparRecado, pegarRecado } from '../H14/recado'
import {
  CLIENTE_ID,
  EXTRATO_EXEMPLO,
  FORMAS_EXEMPLO,
  FORMA_DINHEIRO,
  FORMA_PIX,
  IDS_VENCIDAS,
  NUMERO_RECIBO_EXEMPLO,
  PARCELA_VENCIDA_1,
  PARCELA_VENCIDA_2,
  PARCELAS_DEPOIS_DA_BAIXA,
  RECIBO_ID_EXEMPLO,
  simularExemplo,
} from './exemplo'
import { montarArgsBaixa } from './dados'
import { esquecerMarcasDaMemoria, gravarMarca, lerMarca, limparMarca } from './marca'
import { baixaApareceu, caminhoBaixa, comoFica, conferirFormas, contarRecibos, entraEm, esperas, formasDaBaixa, fotografar, idsDaUrl, pagoNaParcela, resultadoIncerto, totalDaParcela, totalDispensado, type LinhaForma } from './regras'
import { reais } from '@/ui'
import rota from './rota'

const URL_BAIXA = caminhoBaixa(CLIENTE_ID, IDS_VENCIDAS)
const ficha = { path: '/host/financeiro/receber/:clienteId', element: <h1>Ficha aberta</h1> }
const abrir = (urls: string[] = [`/host/financeiro/receber/${CLIENTE_ID}`, URL_BAIXA]) =>
  renderTela(rota, { url: urls, caminho: '/host/financeiro/receber/:clienteId/baixa', rotas: [ficha] })

beforeEach(() => {
  // sem sobra de respostas "uma vez" de um teste para o outro
  Object.values(rpc).forEach((f) => f.mockReset())
  esperas.releitura = 0
  localStorage.clear()
  esquecerMarcasDaMemoria()
  limparRecado()
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.extratoCliente.mockResolvedValue(EXTRATO_EXEMPLO)
  rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a))
  rpc.formasPagamentoCaixa.mockResolvedValue(FORMAS_EXEMPLO)
  rpc.recibosCliente.mockResolvedValue(RECIBOS_EXEMPLO)
  rpc.simularBaixa.mockImplementation(async (a: unknown) => simularExemplo(a))
  rpc.darBaixa.mockResolvedValue(RECIBO_ID_EXEMPLO)
  rpc.recibo.mockResolvedValue({ numero: NUMERO_RECIBO_EXEMPLO })
  rpc.autorizadores.mockResolvedValue(AUTORIZADORES_EXEMPLO)
  rpc.autorizar.mockResolvedValue('token-1')
})

/** Texto do valor de "Valores de hoje" ou de "Pagamento" pelo rótulo, com espaço comum. */
const sem = (t: string | null | undefined) => (t ?? '').replace(/ /g, ' ')

async function esperarBaixa() {
  expect(await screen.findByRole('heading', { name: 'Dar baixa', level: 1 })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 318,76'))
  await waitFor(() => expect(valorPago()).toBe('R$ 318,76'))
}

const campoPago = () => screen.getByLabelText('Valor que o cliente está pagando')
/** O que está escrito no campo do valor pago (espaço comum no lugar do que não quebra). */
const valorPago = () => sem((campoPago() as HTMLInputElement).value)
const digitarPago = (texto: string) => fireEvent.change(campoPago(), { target: { value: texto } })
const confirmar = () => screen.getByRole('button', { name: /Confirmar baixa/ })
const linhaDe = (venda: string) => within(screen.getByRole('table', { name: 'Parcelas da baixa' })).getByRole('row', { name: new RegExp(venda) })

describe('FI-02 · H15 Dar baixa', () => {
  test('FI-02 · devido R$ 318,76, pago R$ 300,00, resta R$ 18,76 (multa e juros primeiro, depois o principal da parcela mais antiga)', async () => {
    abrir()
    await esperarBaixa()
    // as duas parcelas e os valores de hoje vêm do servidor
    expect(screen.getByText('Rafael Coelho Nunes · data da baixa 24/11/2026 (hoje)')).toBeInTheDocument()
    const valores = screen.getByRole('region', { name: 'Valores de hoje' })
    expect(valores).toHaveTextContent('310,00')
    expect(valores).toHaveTextContent('6,20')
    expect(valores).toHaveTextContent('2,56')
    expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 318,76')
    expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 0,00')

    digitarPago('300,00')
    await waitFor(() => expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 18,76'))
    expect(rpc.simularBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_valor_pago: 300, p_desconto: 0, p_dispensar: false })
    // a parcela mais antiga (DAV 004517, 3 de 3) quita; a outra paga R$ 186,44 (4,00 + 1,20 + 181,24) e resta R$ 18,76
    expect(sem(linhaDe('004517').textContent)).toContain('Quitada')
    expect(sem(linhaDe('004702').textContent)).toContain('Paga R$ 186,44 · resta R$ 18,76')
    expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 318,76')
  })

  test('FI-02 · o valor pago vem com o total devido; Confirmar baixa grava hoje, na forma Dinheiro, e volta para a ficha com o recibo', async () => {
    const { rotaAtual } = abrir()
    await esperarBaixa()
    expect(screen.getByLabelText('Valor da forma 1')).toHaveValue('318,76')
    expect(screen.getByText('Entra em Caixa da loja')).toBeInTheDocument()
    expect(rpc.simularBaixa.mock.calls[0][0]).not.toHaveProperty('p_valor_pago') // sem valor: o banco usa o total devido

    fireEvent.click(confirmar())
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`/host/financeiro/receber/${CLIENTE_ID}`)
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
    expect(rpc.darBaixa).toHaveBeenCalledWith({
      p_titulo_ids: IDS_VENCIDAS,
      p_valor_pago: 318.76,
      p_pagamentos: [{ forma_id: FORMA_DINHEIRO, valor: 318.76 }],
      p_desconto: 0,
      p_dispensar_multa_juros: false,
      p_uuid_local: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    // a ficha mostra o recado (a H15 voltou por navigate(-1), que não leva estado)
    const recado = pegarRecado(CLIENTE_ID)
    expect(recado?.titulo).toBe('Baixa feita. Recibo 0144')
    expect(sem(recado?.texto)).toContain('R$ 318,76 recebidos de Rafael Coelho Nunes')
  })

  test('FI-02 · dividir em outra forma: PIX R$ 200,00 + Dinheiro R$ 100,00 somam exatamente os R$ 300,00 pagos', async () => {
    abrir()
    await esperarBaixa()
    digitarPago('300,00')
    await waitFor(() => expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 18,76'))
    fireEvent.change(screen.getByLabelText('Forma 1'), { target: { value: FORMA_PIX } })
    expect(screen.getByText('Entra em Conta PIX')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Valor da forma 1'), { target: { value: '200,00' } })
    // enquanto não somar, não confirma e diz quanto falta
    expect(screen.getByText('Faltam R$ 100,00 para dar o valor pago')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Dividir em outra forma/ }))
    // a forma nova já vem com o que falta, e escolhe uma forma que ainda não está na lista
    expect(screen.getByLabelText('Valor da forma 2')).toHaveValue('100,00')
    expect(screen.getByLabelText('Forma 2')).toHaveValue(FORMA_DINHEIRO)
    expect(screen.getByText('Entra em Caixa da loja')).toBeInTheDocument()
    expect(screen.getByTestId('soma-formas')).toHaveTextContent('300,00')
    expect(screen.queryByText(/Faltam/)).toBeNull()
    expect(confirmar()).toBeEnabled()

    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa).toHaveBeenCalledWith(
      expect.objectContaining({
        p_valor_pago: 300,
        p_pagamentos: [
          { forma_id: FORMA_PIX, valor: 200 },
          { forma_id: FORMA_DINHEIRO, valor: 100 },
        ],
      }),
    )
  })

  test('FI-02 · soma das formas diferente do valor pago bloqueia Confirmar baixa (passa e falta)', async () => {
    abrir()
    await esperarBaixa()
    digitarPago('300,00')
    await waitFor(() => expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 18,76'))
    fireEvent.change(screen.getByLabelText('Valor da forma 1'), { target: { value: '300,01' } })
    expect(screen.getByText('Passam R$ 0,01 do valor pago')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Valor da forma 1'), { target: { value: '299,99' } })
    expect(screen.getByText('Faltam R$ 0,01 para dar o valor pago')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Valor da forma 1'), { target: { value: '300,00' } })
    expect(confirmar()).toBeEnabled()
    expect(rpc.darBaixa).not.toHaveBeenCalled()
  })

  test('FI-02 · valor acima do total devido: avisa, não confirma e não chama dar_baixa', async () => {
    abrir()
    await esperarBaixa()
    digitarPago('400,00')
    expect(await screen.findByText('O valor passa do total devido (R$ 318,76)')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()
    expect(rpc.darBaixa).not.toHaveBeenCalled()
  })

  test('FI-02 · PRAZO e Crédito do cliente não aparecem nas formas da baixa', async () => {
    abrir()
    await esperarBaixa()
    const opcoes = within(screen.getByLabelText('Forma 1')).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes).toEqual(['Dinheiro', 'PIX', 'Débito', 'Crédito'])
  })

  test('FI-02 · desconto reduz o total devido (servidor) e acima do limite pede a senha do supervisor', async () => {
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.desconto_baixa'))
      .mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()
    fireEvent.change(screen.getByLabelText('Desconto'), { target: { value: '20,00' } })
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 298,76'))
    expect(rpc.simularBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_desconto: 20 })
    await waitFor(() => expect(valorPago()).toBe('R$ 298,76'))

    fireEvent.click(confirmar())
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'financeiro.desconto_baixa', p_autorizador_id: AUTORIZADORES_EXEMPLO[0].id, p_senha: '1234' }))
    expect(rpc.darBaixa).toHaveBeenCalledTimes(2)
    expect(rpc.darBaixa.mock.calls[0][0]).not.toHaveProperty('p_token_desconto')
    expect(rpc.darBaixa.mock.calls[1][0]).toMatchObject({ p_desconto: 20, p_valor_pago: 298.76, p_token_desconto: 'token-1' })
  })

  test('FI-02 · Dispensar multa e juros: total devido só o principal e a baixa repete com o token do supervisor', async () => {
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
      .mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()
    expect(screen.getByRole('switch', { name: /Dispensar multa e juros/ })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 310,00'))
    expect(rpc.simularBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_dispensar: true })
    expect(screen.getByText(/Dispensados R\$\s8,76 de multa e juros/)).toBeInTheDocument()
    await waitFor(() => expect(valorPago()).toBe('R$ 310,00'))

    fireEvent.click(confirmar())
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.autorizar).toHaveBeenCalledWith(expect.objectContaining({ p_acao: 'financeiro.dispensar_juros' }))
    expect(rpc.darBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_dispensar_multa_juros: true, p_valor_pago: 310, p_token_dispensa: 'token-1' })
  })

  test('FI-02 · quem fecha a janela da senha (Esc) não leva erro e continua na baixa', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
    abrir()
    await esperarBaixa()
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 310,00'))
    fireEvent.click(confirmar())
    await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Dar baixa', level: 1 })).toBeInTheDocument()
    expect(confirmar()).toBeEnabled()
  })

  test('FI-02 · erro do banco ao dar a baixa aparece na tela e a baixa não sai', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'))
    abrir()
    await esperarBaixa()
    fireEvent.click(confirmar())
    expect(await screen.findByText('A soma das formas tem que dar exatamente o valor pago')).toBeInTheDocument()
    expect(screen.getByText('Não foi possível dar a baixa')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dar baixa', level: 1 })).toBeInTheDocument()
  })

  test('FI-02 · Esc e Cancelar voltam para a ficha sem gravar', async () => {
    const { rotaAtual } = abrir()
    await esperarBaixa()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`/host/financeiro/receber/${CLIENTE_ID}`)
    expect(rpc.darBaixa).not.toHaveBeenCalled()
  })

  test('FI-02 · Enter no campo do valor pago confirma a baixa', async () => {
    abrir()
    await esperarBaixa()
    fireEvent.keyDown(campoPago(), { key: 'Enter' })
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
  })

  test('FI-02 · parcela que já foi paga em outro terminal: avisa e a baixa vale só para as que seguem em aberto', async () => {
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a).filter((p) => p.titulo_id !== PARCELA_VENCIDA_1.titulo_id))
    abrir()
    expect(await screen.findByText('Uma parcela marcada já não está em aberto')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 205,20'))
    expect(rpc.simularBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_titulo_ids: [IDS_VENCIDAS.find((id) => id !== PARCELA_VENCIDA_1.titulo_id)] })
  })

  test('FI-02 · todas as parcelas já pagas: avisa e oferece voltar à ficha', async () => {
    rpc.parcelasCliente.mockResolvedValue([])
    abrir()
    expect(await screen.findByText('Estas parcelas já não estão em aberto')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Pagamento' })).toBeNull()
    expect(confirmar()).toBeDisabled()
  })

  test('FI-02 · sem parcelas na URL: pede para marcar na ficha', async () => {
    abrir([`/host/financeiro/receber/${CLIENTE_ID}/baixa`])
    expect(await screen.findByText(/Nenhuma parcela marcada/)).toBeInTheDocument()
    expect(rpc.simularBaixa).not.toHaveBeenCalled()
  })

  test('FI-02 · sem conexão ao abrir mostra o aviso e Tentar de novo carrega', async () => {
    rpc.formasPagamentoCaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    expect(await screen.findByText('Não foi possível abrir a baixa')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esperarBaixa()
  })
})

describe('FI-02 · regras de apresentação da H15', () => {
  test('FI-02 · simulação do exemplo: devido R$ 318,76, pago R$ 300,00, resta R$ 18,76 e como fica cada parcela', () => {
    const cheia = simularExemplo({ p_titulo_ids: IDS_VENCIDAS })
    expect(cheia.total_devido).toBe(318.76)
    expect(cheia.valor_parcelas).toBe(310)
    expect(cheia.multa).toBe(6.2)
    expect(cheia.juros).toBe(2.56)
    expect(cheia.fica_em_aberto).toBe(0)
    const s = simularExemplo({ p_titulo_ids: IDS_VENCIDAS, p_valor_pago: 300 })
    expect(s.fica_em_aberto).toBe(18.76)
    expect(s.sobra).toBe(0)
    const [antiga, nova] = s.parcelas
    expect(antiga.quitada).toBe(true)
    expect(pagoNaParcela(antiga)).toBe(113.56)
    expect(nova.quitada).toBe(false)
    expect(pagoNaParcela(nova)).toBe(186.44)
    expect(nova.resta).toBe(18.76)
    expect(comoFica(nova, (n) => reais(n)).rotulo.replace(/ /g, ' ')).toBe('Paga R$ 186,44 · resta R$ 18,76')
    expect(comoFica(nova, (n) => reais(n)).curto.replace(/ /g, ' ')).toBe('Resta R$ 18,76')
    expect(comoFica(antiga, (n) => reais(n)).rotulo).toBe('Quitada')
    expect(totalDaParcela(antiga)).toBe(113.56)
  })

  test('FI-02 · pagamento só dá para a multa e os juros: o principal não é tocado (R$ 8,76)', () => {
    const s = simularExemplo({ p_titulo_ids: IDS_VENCIDAS, p_valor_pago: 8.76 })
    expect(s.parcelas.every((p) => p.principal_pago === 0 && p.principal_depois === p.principal)).toBe(true)
    expect(s.fica_em_aberto).toBe(310)
  })

  test('FI-02 · dispensar zera multa e juros e guarda o que foi dispensado', () => {
    const s = simularExemplo({ p_titulo_ids: IDS_VENCIDAS, p_dispensar: true })
    expect(s.total_devido).toBe(310)
    expect(totalDispensado(s)).toBe(8.76)
  })

  test('FI-02 · conferir as formas: soma exata em centavos, linha vazia ou inválida não vale', () => {
    const linha = (formaId: string, texto: string): LinhaForma => ({ chave: texto + formaId, formaId, texto, editado: true })
    expect(conferirFormas([linha('a', '200,00'), linha('b', '100,00')], 300)).toEqual({ soma: 300, ok: true, diferenca: 0 })
    expect(conferirFormas([linha('a', '0,10'), linha('b', '0,20')], 0.3).ok).toBe(true) // 0,1 + 0,2 não vira 0,30000000000000004
    expect(conferirFormas([linha('a', '200,00')], 300)).toMatchObject({ ok: false, diferenca: 100 })
    expect(conferirFormas([linha('a', '350,00')], 300)).toMatchObject({ ok: false, diferenca: -50 })
    expect(conferirFormas([linha('a', '')], 300).ok).toBe(false)
    expect(conferirFormas([linha('', '300,00')], 300).ok).toBe(false)
    expect(conferirFormas([linha('a', '0,00')], 300).ok).toBe(false)
    expect(conferirFormas([], 300).ok).toBe(false)
    expect(conferirFormas([linha('a', '1200.50')], 1200.5).ok).toBe(true)
  })

  test('FI-02 · formas da baixa, onde cada uma entra e a URL das parcelas marcadas', () => {
    expect(formasDaBaixa(FORMAS_EXEMPLO).map((x) => x.nome)).toEqual(['Dinheiro', 'PIX', 'Débito', 'Crédito'])
    expect([entraEm('dinheiro'), entraEm('pix'), entraEm('debito'), entraEm('credito')]).toEqual(['Caixa da loja', 'Conta PIX', 'Banco', 'Banco'])
    expect(caminhoBaixa('c1', ['b', 'a'])).toBe('/host/financeiro/receber/c1/baixa?p=b,a')
    expect(caminhoBaixa('c1', ['b', 'a'], 'r7')).toBe('/host/financeiro/receber/c1/baixa?p=b,a&substitui=r7')
    expect(idsDaUrl('b, a,,b')).toEqual(['a', 'b'])
    expect(idsDaUrl(null)).toEqual([])
  })
})

/** Promessa que o teste resolve ou rejeita quando quiser (resposta que demora ou que se perde). */
function adiada<T>() {
  let resolver: (v: T) => void = () => {}
  let rejeitar: (e: unknown) => void = () => {}
  const promessa = new Promise<T>((res, rej) => {
    resolver = res
    rejeitar = rej
  })
  return { promessa, resolver, rejeitar }
}

describe('FI-02 · H15 baixa em dobro, resposta perdida e travas', () => {
  test('FI-02 · a mesma chave vai em toda nova tentativa depois de resposta perdida; recusa de regra troca a chave', async () => {
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
      .mockRejectedValueOnce(new ErroRpc('valor_acima_devido', 'O valor passa do total devido (R$ 318,76)'))
      .mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()

    fireEvent.click(confirmar())
    expect(await screen.findByText('A resposta do servidor não chegou')).toBeInTheDocument()
    expect(await screen.findByText('Não encontrei a baixa')).toBeInTheDocument()
    const primeira = rpc.darBaixa.mock.calls[0][0] as { p_uuid_local: string }
    expect(primeira.p_uuid_local).toMatch(/^[0-9a-f-]{36}$/)

    await waitFor(() => expect(confirmar()).toBeEnabled())
    fireEvent.click(confirmar())
    expect(await screen.findByText('Não foi possível dar a baixa')).toBeInTheDocument()
    const segunda = rpc.darBaixa.mock.calls[1][0] as { p_uuid_local: string }
    expect(segunda.p_uuid_local).toBe(primeira.p_uuid_local) // resposta perdida: é a mesma baixa

    await waitFor(() => expect(confirmar()).toBeEnabled())
    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    const terceira = rpc.darBaixa.mock.calls[2][0] as { p_uuid_local: string }
    expect(terceira.p_uuid_local).not.toBe(segunda.p_uuid_local) // recusa de regra: nada foi gravado, outra tentativa
  })

  test('FI-02 · a chave é a mesma na primeira tentativa e na que repete com o token do supervisor', async () => {
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
      .mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 310,00'))
    fireEvent.click(confirmar())
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    const [a, b] = rpc.darBaixa.mock.calls.map((c) => (c[0] as { p_uuid_local: string }).p_uuid_local)
    expect(a).toBeTruthy()
    expect(b).toBe(a)
  })

  test('FI-02 · depois de erro sem resposta, Confirmar baixa só volta depois de recarregar as parcelas, duas vezes, e sem prometer que a baixa não existe', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    abrir()
    await esperarBaixa()
    const parcelasAntes = rpc.parcelasCliente.mock.calls.length
    const recibosAntes = rpc.recibosCliente.mock.calls.length
    const simulacoesAntes = rpc.simularBaixa.mock.calls.length
    // a primeira releitura demora: enquanto isso o Confirmar fica travado
    const releitura = adiada<ReturnType<typeof respostaParcelas>>()
    rpc.parcelasCliente.mockImplementationOnce(() => releitura.promessa)

    fireEvent.click(confirmar())
    expect(await screen.findByText('Conferindo se a baixa foi gravada…')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()
    expect(screen.getByText('A resposta do servidor não chegou')).toBeInTheDocument()
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)

    await act(async () => {
      releitura.resolver(respostaParcelas({ p_filtro: 'aberto' }))
      await releitura.promessa
    })
    // nada mudou, mas a tela não confia na primeira leitura: lê de novo (o 504 pode ter terminado a baixa depois)
    expect(await screen.findByText('Não encontrei a baixa')).toBeInTheDocument()
    expect(screen.queryByText(/não foi gravada/i)).toBeNull()
    await waitFor(() => expect(confirmar()).toBeEnabled())
    expect(rpc.parcelasCliente.mock.calls.length).toBe(parcelasAntes + 2)
    expect(rpc.recibosCliente.mock.calls.length).toBe(recibosAntes + 2)
    expect(rpc.simularBaixa.mock.calls.length).toBeGreaterThan(simulacoesAntes)
    expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 318,76')
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
  })

  test('FI-02 · a baixa aparece só na segunda leitura (504 de outro terminal): vai para a ficha, não deixa outra baixa pronta', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('erro_servidor', 'Erro no servidor. Tente de novo'))
    abrir()
    await esperarBaixa()
    // 1ª leitura: igual; 2ª leitura: a baixa já saiu (a 3/3 quitada, a 2/3 com R$ 181,24 pagos)
    rpc.parcelasCliente.mockImplementationOnce(async (a: unknown) => respostaParcelas(a))
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : []))
    fireEvent.click(confirmar())
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
    expect(pegarRecado(CLIENTE_ID)).toMatchObject({ tom: 'aviso', titulo: 'A baixa foi gravada' })
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
  })

  test('FI-02 · a baixa foi gravada e a resposta se perdeu: volta para a ficha com o recado e não deixa outra baixa para o Enter', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    digitarPago('300,00')
    await waitFor(() => expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 18,76'))

    // o servidor gravou: na releitura a 3/3 sumiu e a 2/3 tem R$ 181,24 pagos (e a lista de recibos tem um novo do Lucas)
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : []))
    rpc.recibosCliente.mockResolvedValue([{ ...RECIBOS_EXEMPLO[0], recibo_id: 'r144', numero: 144, usuario: 'Lucas' }, ...RECIBOS_EXEMPLO])
    fireEvent.click(confirmar())
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    // a tela não ficou pronta para outro Enter e não repetiu sozinha
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
    const recado = pegarRecado(CLIENTE_ID)
    expect(recado).toMatchObject({ tom: 'aviso', titulo: 'A baixa foi gravada' })
    expect(recado?.texto).toContain('recibo 0144')
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
  })

  test('FI-02 · baixa só de multa e juros (R$ 8,76) não muda pago nem situação, mas zera multa e juros: a tela acha a baixa', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    digitarPago('8,76')
    await waitFor(() => expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 310,00'))
    // depois de pagar só os encargos: principal igual, multa e juros zerados, total de hoje = principal
    const antes = respostaParcelas({ p_filtro: 'aberto' })
    const soEncargos = antes.map((p) => (p.dias_atraso > 0 ? { ...p, multa: 0, juros: 0, total_hoje: p.valor - p.pago } : p))
    expect(soEncargos.every((p, i) => p.pago === antes[i].pago && p.situacao === antes[i].situacao)).toBe(true)
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? soEncargos : []))
    fireEvent.click(confirmar())
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(pegarRecado(CLIENTE_ID)).toMatchObject({ titulo: 'A baixa foi gravada' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
  })

  test('FI-02 · só o recibo novo do usuário já prova a baixa (parcelas iguais)', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    rpc.recibosCliente.mockResolvedValue([{ ...RECIBOS_EXEMPLO[0], recibo_id: 'r150', numero: 150, usuario: 'Lucas' }, ...RECIBOS_EXEMPLO])
    fireEvent.click(confirmar())
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(pegarRecado(CLIENTE_ID)?.texto).toContain('recibo 0150')
  })

  test('FI-02 · recibo novo de outro usuário não prova a baixa do Lucas', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    rpc.recibosCliente.mockResolvedValue([{ ...RECIBOS_EXEMPLO[0], recibo_id: 'r150', numero: 150, usuario: 'Carla' }, ...RECIBOS_EXEMPLO])
    fireEvent.click(confirmar())
    expect(await screen.findByText('Não encontrei a baixa')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dar baixa', level: 1 })).toBeInTheDocument()
  })

  test('FI-02 · se nem a releitura chega, o Confirmar fica travado até conseguir conferir', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    rpc.parcelasCliente.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    fireEvent.click(confirmar())
    expect(await screen.findByText('Não consegui conferir se a baixa foi gravada')).toBeInTheDocument()
    expect(confirmar()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Conferir de novo' }))
    expect(await screen.findByText('Não encontrei a baixa')).toBeInTheDocument()
    await waitFor(() => expect(confirmar()).toBeEnabled())
  })

  test('FI-02 · recusa de regra não recarrega nada nem trava: o operador corrige e confirma', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('soma_formas', 'A soma das formas tem que dar exatamente o valor pago'))
    abrir()
    await esperarBaixa()
    const parcelasAntes = rpc.parcelasCliente.mock.calls.length
    fireEvent.click(confirmar())
    expect(await screen.findByText('A soma das formas tem que dar exatamente o valor pago')).toBeInTheDocument()
    expect(screen.queryByText('Conferindo se a baixa foi gravada…')).toBeNull()
    expect(rpc.parcelasCliente.mock.calls.length).toBe(parcelasAntes)
    expect(confirmar()).toBeEnabled()
  })

  test('FI-02 · dois toques seguidos em Confirmar baixa gravam uma baixa só', async () => {
    const gravacao = adiada<string>()
    rpc.darBaixa.mockImplementationOnce(() => gravacao.promessa)
    abrir()
    await esperarBaixa()
    fireEvent.click(confirmar())
    fireEvent.click(confirmar())
    fireEvent.keyDown(campoPago(), { key: 'Enter' })
    await act(async () => {
      gravacao.resolver(RECIBO_ID_EXEMPLO)
      await gravacao.promessa
    })
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
  })

  test('FI-02 · dispensar multa e juros com desconto acima do limite: duas senhas, cada token no seu parâmetro, mesma chave', async () => {
    // Carla não tem as funções "dispensar multa e juros" nem "desconto acima do limite": o banco pede uma senha por função
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'], loja: LOJA_PNZ })
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.desconto_baixa'))
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.desconto_baixa'))
      .mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    rpc.autorizar.mockResolvedValueOnce('tok-dispensa').mockResolvedValueOnce('tok-desconto')
    abrir()
    await esperarBaixa()
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    fireEvent.change(screen.getByLabelText('Desconto'), { target: { value: '20,00' } })
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 290,00'))
    await waitFor(() => expect(confirmar()).toBeEnabled()) // sem trava: dispensa e desconto juntos

    fireEvent.click(confirmar())
    const primeira = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(primeira).getAllByLabelText(/Senha/)[0], { target: { value: '1111' } })
    fireEvent.click(within(primeira).getByRole('button', { name: /Autorizar/ }))
    // com o token da dispensa o banco ainda pede a senha do desconto; a tela repete já com o token que valeu e a janela volta
    await waitFor(() => expect(rpc.darBaixa).toHaveBeenCalledTimes(3))
    const segunda = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(segunda).getAllByLabelText(/Senha/)[0], { target: { value: '2222' } })
    fireEvent.click(within(segunda).getByRole('button', { name: /Autorizar/ }))
    await screen.findByRole('heading', { name: 'Ficha aberta' })

    expect(rpc.autorizar.mock.calls.map((c) => (c[0] as { p_acao: string }).p_acao)).toEqual(['financeiro.dispensar_juros', 'financeiro.desconto_baixa'])
    expect(rpc.darBaixa).toHaveBeenCalledTimes(4)
    const [a, b, c, d] = rpc.darBaixa.mock.calls.map((x) => x[0] as Record<string, unknown>)
    expect(a).not.toHaveProperty('p_token_dispensa')
    expect(a).not.toHaveProperty('p_token_desconto')
    for (const meio of [b, c]) {
      expect(meio).toMatchObject({ p_dispensar_multa_juros: true, p_desconto: 20, p_token_dispensa: 'tok-dispensa' })
      expect(meio).not.toHaveProperty('p_token_desconto')
    }
    expect(d).toMatchObject({ p_dispensar_multa_juros: true, p_desconto: 20, p_valor_pago: 290, p_token_dispensa: 'tok-dispensa', p_token_desconto: 'tok-desconto' })
    expect(d).not.toHaveProperty('p_token') // o p_token antigo não vai mais
    for (const x of [b, c, d]) expect(x.p_uuid_local).toBe(a.p_uuid_local)
  })

  test('FI-03 · baixa certa depois de desfazer: avisa que substitui o recibo desfeito e manda p_substitui_recibo_id', async () => {
    rpc.recibo.mockImplementation(async (a: { p_recibo_id: string }) => (a.p_recibo_id === 'r142' ? { numero: 142 } : { numero: NUMERO_RECIBO_EXEMPLO }))
    abrir([`/host/financeiro/receber/${CLIENTE_ID}`, caminhoBaixa(CLIENTE_ID, IDS_VENCIDAS, 'r142')])
    await esperarBaixa()
    expect(await screen.findByText('Esta baixa substitui o recibo Nº 0142 (desfeito)')).toBeInTheDocument()
    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa.mock.calls[0][0]).toMatchObject({ p_titulo_ids: IDS_VENCIDAS, p_substitui_recibo_id: 'r142' })
    expect(rpc.recibo).toHaveBeenCalledWith({ p_recibo_id: 'r142' })
  })

  test('FI-03 · baixa comum não leva p_substitui_recibo_id nem o aviso', async () => {
    abrir()
    await esperarBaixa()
    expect(screen.queryByText(/substitui o recibo/)).toBeNull()
    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa.mock.calls[0][0]).not.toHaveProperty('p_substitui_recibo_id')
  })

  test('FI-02 · só desconto acima do limite: um token, no p_token_desconto', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'], loja: LOJA_PNZ })
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.desconto_baixa')).mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()
    fireEvent.change(screen.getByLabelText('Desconto'), { target: { value: '30,00' } })
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 288,76'))
    fireEvent.click(confirmar())
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(2)
    expect(rpc.darBaixa.mock.calls[1][0]).toMatchObject({ p_desconto: 30, p_token_desconto: 'token-1' })
    expect(rpc.darBaixa.mock.calls[1][0]).not.toHaveProperty('p_token_dispensa')
  })

  test('FI-02 · cancelar a segunda senha: nada é gravado, sem erro na tela, e dá para tentar de novo', async () => {
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'], loja: LOJA_PNZ })
    rpc.darBaixa
      .mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
      .mockRejectedValue(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.desconto_baixa'))
    abrir()
    await esperarBaixa()
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    fireEvent.change(screen.getByLabelText('Desconto'), { target: { value: '20,00' } })
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 290,00'))
    fireEvent.click(confirmar())
    const primeira = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(primeira).getAllByLabelText(/Senha/)[0], { target: { value: '1111' } })
    fireEvent.click(within(primeira).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(rpc.darBaixa).toHaveBeenCalledTimes(3))
    await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Senha do supervisor' })).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Dar baixa', level: 1 })).toBeInTheDocument()
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
    expect(confirmar()).toBeEnabled()
  })

  test('FI-02 · o banco volta a pedir a senha de uma função que já tem token: o erro sobe e a tela mostra', async () => {
    rpc.darBaixa.mockRejectedValue(new ErroRpc('senha_supervisor', 'Precisa da senha do supervisor', 'financeiro.dispensar_juros'))
    definirSessaoTeste({ nome: 'Carla', perfil: 'operador_caixa', permissoes: ['host.acessar', 'financeiro.receber_ver', 'financeiro.baixa'], loja: LOJA_PNZ })
    abrir()
    await esperarBaixa()
    fireEvent.click(screen.getByRole('switch', { name: /Dispensar multa e juros/ }))
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 310,00'))
    fireEvent.click(confirmar())
    const senha = await screen.findByRole('dialog', { name: 'Senha do supervisor' })
    fireEvent.change(within(senha).getAllByLabelText(/Senha/)[0], { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    expect(await screen.findByText('Não foi possível dar a baixa')).toBeInTheDocument()
    expect(screen.getByText('Precisa da senha do supervisor')).toBeInTheDocument()
    expect(rpc.darBaixa).toHaveBeenCalledTimes(2) // sem laço: uma tentativa sem token, uma com
    expect(rpc.autorizar).toHaveBeenCalledTimes(1)
  })

  test('FI-02 · "Entra em" mostra o nome da conta que o banco manda (conta_nome)', async () => {
    rpc.formasPagamentoCaixa.mockResolvedValue(FORMAS_EXEMPLO.map((f) => (f.tipo === 'pix' ? { ...f, conta_nome: 'Sicredi PIX Petrolina' } : f)))
    abrir()
    await esperarBaixa()
    fireEvent.change(screen.getByLabelText('Forma 1'), { target: { value: FORMA_PIX } })
    expect(screen.getByText('Entra em Sicredi PIX Petrolina')).toBeInTheDocument()
  })

  test('FI-02 · enquanto a simulação do que está na tela não chega, a grade mostra "…" e não o valor velho', async () => {
    abrir()
    await esperarBaixa()
    expect(sem(linhaDe('004702').textContent)).toContain('205,20')
    const nova = adiada<ReturnType<typeof simularExemplo>>()
    rpc.simularBaixa.mockImplementation(() => nova.promessa)

    digitarPago('300,00')
    // valor pago novo: a grade e o "fica em aberto" esperam; os valores de hoje não dependem do valor pago
    expect(sem(linhaDe('004702').textContent)).not.toContain('Quitada')
    expect(sem(linhaDe('004517').textContent)).not.toContain('Quitada')
    expect(linhaDe('004517')).toHaveTextContent('…')
    expect(linhaDe('004702')).toHaveTextContent('…')
    expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('—')
    expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 318,76')
    expect(confirmar()).toBeDisabled()

    await act(async () => {
      nova.resolver(simularExemplo({ p_titulo_ids: IDS_VENCIDAS, p_valor_pago: 300 }))
      await nova.promessa
    })
    await waitFor(() => expect(sem(linhaDe('004702').textContent)).toContain('Paga R$ 186,44 · resta R$ 18,76'))
    expect(screen.getByTestId('fica-em-aberto')).toHaveTextContent('R$ 18,76')
  })

  test('FI-02 · desconto novo: os valores de hoje também esperam a simulação (…)', async () => {
    abrir()
    await esperarBaixa()
    const nova = adiada<ReturnType<typeof simularExemplo>>()
    rpc.simularBaixa.mockImplementation(() => nova.promessa)
    fireEvent.change(screen.getByLabelText('Desconto'), { target: { value: '20,00' } })
    expect(screen.getByTestId('total-devido')).toHaveTextContent('…')
    await act(async () => {
      nova.resolver(simularExemplo({ p_titulo_ids: IDS_VENCIDAS, p_desconto: 20 }))
      await nova.promessa
    })
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 298,76'))
  })

  test('FI-02 · parcela de outra loja fica fora da baixa, com aviso (loja_id da parcela)', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    rpc.parcelasCliente.mockImplementation(async (a: unknown) =>
      respostaParcelas(a).map((p) => (p.titulo_id === PARCELA_VENCIDA_1.titulo_id ? { ...p, loja_id: LOJA_LEM.id } : { ...p, loja_id: LOJA_PNZ.id })),
    )
    abrir()
    expect(await screen.findByText('Uma parcela marcada é da loja LEM')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('total-devido')).toHaveTextContent('R$ 205,20'))
    expect(rpc.simularBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_titulo_ids: [PARCELA_VENCIDA_2.titulo_id] })
    expect(screen.queryByRole('row', { name: /004517/ })).toBeNull()
    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa.mock.calls[0][0]).toMatchObject({ p_titulo_ids: [PARCELA_VENCIDA_2.titulo_id] })
  })

  test('FI-02 · todas as parcelas marcadas são de outra loja: nada de baixa, só o aviso e Voltar à ficha', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a).map((p) => ({ ...p, loja_id: LOJA_LEM.id })))
    abrir()
    expect(await screen.findByText('As parcelas marcadas são de outra loja')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Pagamento' })).toBeNull()
    expect(confirmar()).toBeDisabled()
    expect(rpc.simularBaixa).not.toHaveBeenCalled()
  })

  test('FI-02 · parcelas todas da loja da sessão: nenhum aviso de loja', async () => {
    definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ, lojas: [LOJA_PNZ, LOJA_LEM] })
    abrir()
    await esperarBaixa()
    expect(screen.queryByText(/parcelas? marcadas? (é|são) da loja/)).toBeNull()
    expect(confirmar()).toBeEnabled()
  })
})

describe('FI-02 · regras da baixa em dobro', () => {
  test('FI-02 · só erro sem resposta é incerto; recusa de regra, senha e cancelamento não são', () => {
    expect(resultadoIncerto(new ErroRpc('sem_conexao', 'x'))).toBe(true)
    expect(resultadoIncerto(new ErroRpc('erro_servidor', 'x'))).toBe(true)
    expect(resultadoIncerto(new Error('boom'))).toBe(true)
    for (const codigo of ['soma_formas', 'valor_acima_devido', 'senha_supervisor', 'cancelado', 'sessao_expirada', 'parcelas_misturadas']) {
      expect(resultadoIncerto(new ErroRpc(codigo, 'x'))).toBe(false)
    }
  })

  test('FI-02 · baixaApareceu: parcela que sumiu ou com mais pago = a baixa foi gravada; igual = não foi', () => {
    const antes = respostaParcelas({ p_filtro: 'vencidas' })
    expect(baixaApareceu(antes, antes)).toBe(false)
    expect(baixaApareceu(antes, antes.slice(1))).toBe(true)
    expect(baixaApareceu(antes, antes.map((p, i) => (i === 1 ? { ...p, pago: 181.24 } : p)))).toBe(true)
    expect(baixaApareceu(antes, antes.map((p, i) => (i === 0 ? { ...p, situacao: 'quitado' } : p)))).toBe(true)
  })

  test('FI-02 · montarArgsBaixa: chave em p_uuid_local e cada token no parâmetro da sua ação (nunca p_token)', () => {
    const pedido = { tituloIds: IDS_VENCIDAS, valorPago: 300, desconto: 0, dispensar: false, pagamentos: [{ forma_id: FORMA_DINHEIRO, valor: 300 }], chave: 'chave-1' }
    expect(montarArgsBaixa(pedido)).toEqual({
      p_titulo_ids: IDS_VENCIDAS,
      p_valor_pago: 300,
      p_pagamentos: [{ forma_id: FORMA_DINHEIRO, valor: 300 }],
      p_desconto: 0,
      p_dispensar_multa_juros: false,
      p_uuid_local: 'chave-1',
    })
    const comTokens = montarArgsBaixa({ ...pedido, dispensar: true, desconto: 20, tokenDispensa: 'td', tokenDesconto: 'tc' })
    expect(comTokens).toMatchObject({ p_dispensar_multa_juros: true, p_desconto: 20, p_token_dispensa: 'td', p_token_desconto: 'tc', p_uuid_local: 'chave-1' })
    expect(comTokens).not.toHaveProperty('p_token')
    expect(montarArgsBaixa({ ...pedido, tokenDesconto: null })).not.toHaveProperty('p_token_desconto')
  })
})

describe('FI-02 · H15 marca de baixa incerta (F5, voltar à ficha, outra aba) e Enter global', () => {
  test('FI-02 · F5 com o pedido no ar: a próxima abertura confere o servidor e, achando a baixa, vai para a ficha', async () => {
    const noAr = adiada<string>()
    rpc.darBaixa.mockImplementationOnce(() => noAr.promessa) // a resposta nunca volta: o F5 acontece no meio
    abrir()
    await esperarBaixa()
    fireEvent.click(confirmar())
    await waitFor(() => expect(rpc.darBaixa).toHaveBeenCalledTimes(1))
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toMatchObject({ usuario: 'Lucas', recibosAntes: 3 })

    // F5: a página some e reabre (a marca está no navegador); o servidor terminou a baixa
    cleanup()
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : []))
    const { rotaAtual } = abrir([URL_BAIXA])
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`/host/financeiro/receber/${CLIENTE_ID}`)
    expect(pegarRecado(CLIENTE_ID)).toMatchObject({ titulo: 'A baixa foi gravada' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
  })

  test('FI-02 · F5 e nada achado: abre travado, confere duas vezes, libera com a mesma chave e apaga a marca', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor')).mockResolvedValueOnce(RECIBO_ID_EXEMPLO)
    abrir()
    await esperarBaixa()
    // a releitura também falha: a marca fica
    rpc.parcelasCliente.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    fireEvent.click(confirmar())
    expect(await screen.findByText('Não consegui conferir se a baixa foi gravada')).toBeInTheDocument()
    const chave1 = (rpc.darBaixa.mock.calls[0][0] as { p_uuid_local: string }).p_uuid_local
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)?.chave).toBe(chave1)

    // F5 com a rede de volta: a tela abre já conferindo, com o Confirmar travado
    cleanup()
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a))
    const leituras = rpc.parcelasCliente.mock.calls.length
    abrir([URL_BAIXA])
    expect(await screen.findByText('Não encontrei a baixa')).toBeInTheDocument()
    expect(rpc.parcelasCliente.mock.calls.length).toBe(leituras + 2)
    await esperarBaixa()
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()

    // a nova tentativa leva a mesma chave: se a primeira tinha sido gravada, o banco devolve o mesmo recibo
    fireEvent.click(confirmar())
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect((rpc.darBaixa.mock.calls[1][0] as { p_uuid_local: string }).p_uuid_local).toBe(chave1)
  })

  test('FI-02 · voltar à ficha e abrir a mesma baixa: a marca ainda vale', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    abrir()
    await esperarBaixa()
    rpc.parcelasCliente.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    fireEvent.click(confirmar())
    await screen.findByText('Não consegui conferir se a baixa foi gravada')
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) // volta à ficha
    })
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : []))
    cleanup()
    abrir() // o operador abre a baixa de novo (mesmo cliente, mesmas parcelas)
    expect(await screen.findByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(pegarRecado(CLIENTE_ID)).toMatchObject({ titulo: 'A baixa foi gravada' })
  })

  test('FI-02 · saiu com Esc enquanto a conferência rodava e a baixa apareceu: o recado fica e a tela não volta mais uma vez', async () => {
    rpc.darBaixa.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    const { rotaAtual } = abrir(['/host/financeiro/receber', `/host/financeiro/receber/${CLIENTE_ID}`, URL_BAIXA])
    await esperarBaixa()
    const leitura = adiada<ReturnType<typeof respostaParcelas>>()
    rpc.parcelasCliente.mockImplementationOnce(() => leitura.promessa)
    fireEvent.click(confirmar())
    await screen.findByText('Conferindo se a baixa foi gravada…')
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) // o operador volta para a ficha
    })
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    rpc.parcelasCliente.mockImplementation(async (a: unknown) => ((a as { p_filtro?: string }).p_filtro === 'aberto' ? PARCELAS_DEPOIS_DA_BAIXA : []))
    await act(async () => {
      leitura.resolver(PARCELAS_DEPOIS_DA_BAIXA)
      await leitura.promessa
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(screen.getByRole('heading', { name: 'Ficha aberta' })).toBeInTheDocument()
    expect(rotaAtual()).toBe(`/host/financeiro/receber/${CLIENTE_ID}`)
    expect(lerMarca(CLIENTE_ID, IDS_VENCIDAS)).toBeNull()
    expect(pegarRecado(CLIENTE_ID)).toMatchObject({ titulo: 'A baixa foi gravada' })
  })

  test('FI-02 · a marca é por cliente e por parcelas: outra baixa abre normal', async () => {
    gravarMarca('outro-cliente', IDS_VENCIDAS, { chave: 'x', em: Date.now(), usuario: 'Lucas', recibosAntes: 0, parcelas: [] })
    gravarMarca(CLIENTE_ID, [PARCELA_VENCIDA_1.titulo_id], { chave: 'y', em: Date.now(), usuario: 'Lucas', recibosAntes: 0, parcelas: [] })
    abrir()
    await esperarBaixa()
    expect(screen.queryByText('Conferindo se a baixa foi gravada…')).toBeNull()
  })

  test('FI-02 · Enter fora de campo, apertado duas vezes no mesmo instante, grava uma baixa só (trava com useRef)', async () => {
    const gravacao = adiada<string>()
    rpc.darBaixa.mockImplementationOnce(() => gravacao.promessa)
    abrir()
    await esperarBaixa()
    ;(document.activeElement as HTMLElement | null)?.blur() // foco no corpo da página: quem responde é o atalho global
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await act(async () => {
      gravacao.resolver(RECIBO_ID_EXEMPLO)
      await gravacao.promessa
    })
    await screen.findByRole('heading', { name: 'Ficha aberta' })
    expect(rpc.darBaixa).toHaveBeenCalledTimes(1)
  })
})

describe('FI-02 · marca de baixa incerta e comparação das parcelas', () => {
  test('FI-02 · gravar, ler, limpar; ordem dos ids não importa; marca de mais de um dia vale nada', () => {
    const marca = { chave: 'c', em: Date.now(), usuario: 'Lucas', recibosAntes: 2, parcelas: fotografar(respostaParcelas({ p_filtro: 'vencidas' })) }
    expect(lerMarca('c1', ['b', 'a'])).toBeNull()
    gravarMarca('c1', ['b', 'a'], marca)
    expect(lerMarca('c1', ['a', 'b'])).toMatchObject({ chave: 'c', recibosAntes: 2 })
    expect(lerMarca('c2', ['a', 'b'])).toBeNull()
    limparMarca('c1', ['a', 'b'])
    expect(lerMarca('c1', ['b', 'a'])).toBeNull()
    gravarMarca('c1', ['a'], { ...marca, em: Date.now() - 25 * 60 * 60 * 1000 })
    expect(lerMarca('c1', ['a'])).toBeNull()
  })

  test('FI-02 · sem localStorage a marca vale na memória da página', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('bloqueado')
      },
    })
    try {
      gravarMarca('c9', ['a'], { chave: 'm', em: Date.now(), usuario: 'Lucas', recibosAntes: 0, parcelas: [] })
      expect(lerMarca('c9', ['a'])?.chave).toBe('m')
      limparMarca('c9', ['a'])
      expect(lerMarca('c9', ['a'])).toBeNull()
    } finally {
      if (real) Object.defineProperty(window, 'localStorage', real)
    }
  })

  test('FI-02 · baixaApareceu vê multa, juros e total de hoje (baixa só de encargos) e contarRecibos conta os do usuário', () => {
    const antes = fotografar(respostaParcelas({ p_filtro: 'vencidas' }))
    const depois = respostaParcelas({ p_filtro: 'vencidas' })
    expect(baixaApareceu(antes, depois)).toBe(false)
    expect(baixaApareceu(antes, depois.map((p, i) => (i === 0 ? { ...p, multa: 0 } : p)))).toBe(true)
    expect(baixaApareceu(antes, depois.map((p, i) => (i === 0 ? { ...p, juros: 0 } : p)))).toBe(true)
    expect(baixaApareceu(antes, depois.map((p, i) => (i === 1 ? { ...p, total_hoje: p.valor } : p)))).toBe(true)
    expect(contarRecibos(RECIBOS_EXEMPLO, 'Lucas')).toBe(3)
    expect(contarRecibos(RECIBOS_EXEMPLO, 'Carla')).toBe(2)
    expect(contarRecibos(RECIBOS_EXEMPLO, 'Ninguém')).toBe(0)
  })
})
