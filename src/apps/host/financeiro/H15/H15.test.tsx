import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const rpc = vi.hoisted(() => ({
  extratoCliente: vi.fn(),
  parcelasCliente: vi.fn(),
  formasPagamentoCaixa: vi.fn(),
  simularBaixa: vi.fn(),
  darBaixa: vi.fn(),
  recibo: vi.fn(),
  autorizadores: vi.fn(),
  autorizar: vi.fn(),
}))
vi.mock('@/lib/rpc', async (original) => ({ ...(await original<typeof import('@/lib/rpc')>()), ...rpc }))

import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, LOJA_PNZ } from '@/lib/sessao/testes'
import { renderTela } from '@testes/unit/utilitarios/render'
import { AUTORIZADORES_EXEMPLO, respostaParcelas } from '../H14/exemplo'
import { pegarRecado } from '../H14/recado'
import {
  CLIENTE_ID,
  EXTRATO_EXEMPLO,
  FORMAS_EXEMPLO,
  FORMA_DINHEIRO,
  FORMA_PIX,
  IDS_VENCIDAS,
  NUMERO_RECIBO_EXEMPLO,
  PARCELA_VENCIDA_1,
  RECIBO_ID_EXEMPLO,
  simularExemplo,
} from './exemplo'
import { caminhoBaixa, comoFica, conferirFormas, entraEm, formasDaBaixa, idsDaUrl, pagoNaParcela, totalDaParcela, totalDispensado, type LinhaForma } from './regras'
import { reais } from '@/ui'
import rota from './rota'

const URL_BAIXA = caminhoBaixa(CLIENTE_ID, IDS_VENCIDAS)
const ficha = { path: '/host/financeiro/receber/:clienteId', element: <h1>Ficha aberta</h1> }
const abrir = (urls: string[] = [`/host/financeiro/receber/${CLIENTE_ID}`, URL_BAIXA]) =>
  renderTela(rota, { url: urls, caminho: '/host/financeiro/receber/:clienteId/baixa', rotas: [ficha] })

beforeEach(() => {
  pegarRecado()
  definirSessaoTeste({ nome: 'Lucas', perfil: 'administrador', principal: true, loja: LOJA_PNZ })
  rpc.extratoCliente.mockResolvedValue(EXTRATO_EXEMPLO)
  rpc.parcelasCliente.mockImplementation(async (a: unknown) => respostaParcelas(a))
  rpc.formasPagamentoCaixa.mockResolvedValue(FORMAS_EXEMPLO)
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
    })
    // a ficha mostra o recado (a H15 voltou por navigate(-1), que não leva estado)
    const recado = pegarRecado()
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
    expect(rpc.darBaixa.mock.calls[0][0]).not.toHaveProperty('p_token')
    expect(rpc.darBaixa.mock.calls[1][0]).toMatchObject({ p_desconto: 20, p_valor_pago: 298.76, p_token: 'token-1' })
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
    expect(rpc.darBaixa.mock.calls.at(-1)?.[0]).toMatchObject({ p_dispensar_multa_juros: true, p_valor_pago: 310, p_token: 'token-1' })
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
    expect(idsDaUrl('b, a,,b')).toEqual(['a', 'b'])
    expect(idsDaUrl(null)).toEqual([])
  })
})
