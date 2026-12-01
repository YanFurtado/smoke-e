import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as dados from './dados'
import { AGORA_DENTRO_DO_PRAZO, AGORA_FORA_DO_PRAZO, MOTIVO, NFCE_ID, NOTA, PRAZO_DA_NOTA } from './exemplo'
import { JanelaCancelarNfce } from './JanelaCancelarNfce'

vi.mock('./dados', async (orig) => ({
  ...(await orig<typeof import('./dados')>()),
  agoraServidor: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
  cancelar: vi.fn(),
  consultarNaSefaz: vi.fn(),
  prazoDaNota: vi.fn(),
}))
const m = vi.mocked(dados)

const TOKEN = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  definirSessaoTeste({ perfil: 'operador_caixa', nome: 'Arthur', permissoes: ['nfce.vender'] })
  m.agoraServidor.mockResolvedValue(AGORA_DENTRO_DO_PRAZO)
  m.listarAutorizadores.mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
  m.pedirToken.mockResolvedValue(TOKEN)
  m.prazoDaNota.mockResolvedValue({ ...PRAZO_DA_NOTA })
  m.cancelar.mockResolvedValue({ status: 200, cancelada: true, tipo_evento: '110111', cstat: '135', motivo: 'Evento registrado e vinculado a NFC-e', protocolo: '126260019999999' })
})
afterEach(() => vi.clearAllMocks())

function abrir() {
  const aoFechar = vi.fn()
  const aoCancelada = vi.fn()
  render(<JanelaCancelarNfce aberta nota={NOTA} aoFechar={aoFechar} aoCancelada={aoCancelada} />)
  return { aoFechar, aoCancelada }
}
const escrever = (rotulo: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } })
const botaoCancelar = () => screen.getByRole('button', { name: /Cancelar NFC-e/ })

describe('N06 · Cancelar NFC-e', () => {
  test('FS-08 · mostra a nota, o prazo restante pela hora do servidor (13 min dos 30) e o evento 110111 da SEFAZ-PE', async () => {
    abrir()
    expect(screen.getByRole('dialog', { name: 'Cancelar NFC-e 4.823' })).toBeInTheDocument()
    expect(screen.getByText(/Série 1 · Mariana Albuquerque/)).toBeInTheDocument()
    expect(screen.getByText('R$ 95,00')).toBeInTheDocument()
    expect(screen.getByText(/protocolo 126260019482317/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('n06-prazo')).toHaveTextContent('0 h 13 min'))
    expect(m.prazoDaNota).toHaveBeenCalledWith(NFCE_ID)
    expect(screen.getByText(/Evento de cancelamento \(110111\) enviado à SEFAZ-PE/)).toBeInTheDocument()
  })

  test('FS-08 · o prazo vem do banco (fiscal_preparar_evento), com a hora do servidor da mesma resposta: 60 min da loja, faltam 43', async () => {
    m.prazoDaNota.mockResolvedValue({ cancelavelAte: '2026-11-24T18:42:51-03:00', agora: AGORA_DENTRO_DO_PRAZO, prazoMin: 60, base: 'emissao' })
    abrir()
    await waitFor(() => expect(screen.getByTestId('n06-prazo')).toHaveTextContent('0 h 43 min'))
    expect(m.prazoDaNota).toHaveBeenCalledWith(NFCE_ID)
  })

  test('FS-08 · prazo contado da autorização (base da loja): o banco já diz até quando; a janela só mostra o que resta', async () => {
    m.prazoDaNota.mockResolvedValue({ cancelavelAte: '2026-11-24T18:20:00-03:00', agora: AGORA_DENTRO_DO_PRAZO, prazoMin: 30, base: 'autorizacao' })
    abrir()
    await waitFor(() => expect(screen.getByTestId('n06-prazo')).toHaveTextContent('0 h 20 min')) // 18:20:00 - 17:59:51 = 20:09
  })

  test('FS-08 · o banco não devolveu o prazo (leitura falhou): cai para a emissão + 30 min provisórios, com a hora do servidor', async () => {
    m.prazoDaNota.mockRejectedValue(new Error('sem conexão'))
    abrir()
    await waitFor(() => expect(screen.getByTestId('n06-prazo')).toHaveTextContent('0 h 13 min'))
    expect(m.agoraServidor).toHaveBeenCalled() // caiu para a hora do servidor + 30 min provisórios
  })

  test('FS-08 · prazo que o banco diz vencido: trava (hora do servidor depois do cancelavel_ate)', async () => {
    m.prazoDaNota.mockResolvedValue({ ...PRAZO_DA_NOTA, agora: AGORA_FORA_DO_PRAZO })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    abrir()
    expect(await screen.findByText('Prazo de cancelamento encerrado')).toBeInTheDocument()
    expect(botaoCancelar()).toBeDisabled()
  })

  test('FS-08 · avisa que o cancelamento da nota não estorna a venda (estoque e caixa): cancelar a venda em DAVs emitidos', async () => {
    abrir()
    expect(screen.getByTestId('n06-estorno')).toHaveTextContent('Cancelar a NFC-e não estorna a venda: depois, cancele a venda em DAVs emitidos.')
  })

  test('FS-08 · motivo com menos de 15 caracteres não envia: mostra o erro e a contagem', async () => {
    abrir()
    escrever('Motivo do cancelamento', 'desistiu')
    expect(screen.getByTestId('n06-contagem')).toHaveTextContent('8 caracteres · mínimo 15')
    escrever(/Senha/, '1234')
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('Pelo menos 15 caracteres')).toBeInTheDocument()
    expect(m.pedirToken).not.toHaveBeenCalled()
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  test('FS-08 · operador sem permissão: pede a senha do supervisor, o token vai junto da justificativa', async () => {
    const { aoCancelada, aoFechar } = abrir()
    await screen.findByText('Carla · Supervisor de caixa')
    expect(m.listarAutorizadores).toHaveBeenCalledWith('loja-pnz')
    escrever('Motivo do cancelamento', `  ${MOTIVO}  `)
    expect(screen.getByTestId('n06-contagem')).toHaveTextContent(`${MOTIVO.length} caracteres · mínimo 15`)
    escrever(/Senha/, '4321')
    fireEvent.click(botaoCancelar())
    await waitFor(() => expect(m.cancelar).toHaveBeenCalledWith(NFCE_ID, MOTIVO, TOKEN))
    expect(m.pedirToken).toHaveBeenCalledWith('u-carla', '4321', `Cancelar NFC-e 4823 · ${MOTIVO}`)
    await waitFor(() => expect(aoCancelada).toHaveBeenCalledWith(expect.objectContaining({ cancelada: true, protocolo: '126260019999999' })))
    expect(aoFechar).toHaveBeenCalled()
  })

  test('FS-08 · senha errada: apaga a senha, mostra o erro e não manda nada à SEFAZ', async () => {
    m.pedirToken.mockRejectedValue(new Error('Senha incorreta'))
    const { aoCancelada, aoFechar } = abrir()
    await screen.findByText('Carla · Supervisor de caixa')
    escrever('Motivo do cancelamento', MOTIVO)
    escrever(/Senha/, '0000')
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('Senha incorreta')).toBeInTheDocument()
    expect(screen.getByLabelText(/Senha/)).toHaveValue('')
    expect(m.cancelar).not.toHaveBeenCalled()
    expect(aoCancelada).not.toHaveBeenCalled()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('FS-08 · sem senha digitada pede a senha antes de falar com o servidor', async () => {
    abrir()
    await screen.findByText('Carla · Supervisor de caixa')
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('Escolha quem autoriza e digite a senha')).toBeInTheDocument()
    expect(m.pedirToken).not.toHaveBeenCalled()
  })

  test('FS-08 · quem já tem fiscal.cancelar_nfce (gerente) não vê senha e cancela sem token', async () => {
    definirSessaoTeste({ perfil: 'gerente', nome: 'Lucas', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada } = abrir()
    expect(screen.queryByText('Autorização do supervisor')).toBeNull()
    expect(m.listarAutorizadores).not.toHaveBeenCalled()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    await waitFor(() => expect(m.cancelar).toHaveBeenCalledWith(NFCE_ID, MOTIVO, null))
    expect(m.pedirToken).not.toHaveBeenCalled()
    await waitFor(() => expect(aoCancelada).toHaveBeenCalled())
  })

  test('FS-08 · prazo encerrado pela hora do servidor: avisa, trava o motivo e o botão', async () => {
    m.prazoDaNota.mockResolvedValue({ ...PRAZO_DA_NOTA, agora: AGORA_FORA_DO_PRAZO })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    abrir()
    expect(await screen.findByText('Prazo de cancelamento encerrado')).toBeInTheDocument()
    expect(screen.getByTestId('n06-prazo')).toHaveTextContent('encerrado')
    expect(screen.getByLabelText('Motivo do cancelamento')).toBeDisabled()
    expect(botaoCancelar()).toBeDisabled()
    fireEvent.click(botaoCancelar())
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  test('FS-08 · o banco recusa (prazo da UF, nota que não está autorizada): mostra o texto dele e mantém a janela', async () => {
    m.cancelar.mockResolvedValue({ status: 422, erro: 'Prazo de cancelamento da SEFAZ-PE encerrado (30 min)' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada, aoFechar } = abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('Prazo de cancelamento da SEFAZ-PE encerrado (30 min)')).toBeInTheDocument()
    expect(aoCancelada).not.toHaveBeenCalled()
    expect(aoFechar).not.toHaveBeenCalled()
    expect(botaoCancelar()).toBeEnabled()
  })

  test('FS-08 · a SEFAZ não registra o evento: mostra cStat e motivo e não marca como cancelada', async () => {
    m.cancelar.mockResolvedValue({ status: 200, cancelada: false, cstat: '220', motivo: 'Rejeição: prazo de cancelamento superior ao previsto na Legislação' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada } = abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText(/A SEFAZ não registrou o cancelamento: 220 Rejeição: prazo/)).toBeInTheDocument()
    expect(aoCancelada).not.toHaveBeenCalled()
  })

  test('FS-08 · sem resposta da SEFAZ (504): o evento pode ter sido registrado, manda consultar e não deixa a janela fechar sozinha', async () => {
    m.cancelar.mockResolvedValue({ status: 504, erro: 'nfe-service sem resposta (tempo esgotado)', codigo: 'sem_resposta' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada, aoFechar } = abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText('A SEFAZ não respondeu. O cancelamento pode ter sido registrado: consulte a SEFAZ antes de tentar de novo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeEnabled()
    expect(aoCancelada).not.toHaveBeenCalled()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('FS-08 · consultar depois do 504: a SEFAZ diz cancelada, a janela conclui como cancelada', async () => {
    m.cancelar.mockResolvedValue({ status: 504, codigo: 'sem_resposta', erro: 'sem resposta' })
    m.consultarNaSefaz.mockResolvedValue({ status: 200, situacao: 'cancelada', cstat: '101', motivo: 'Cancelamento de NF-e homologado' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada, aoFechar } = abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    fireEvent.click(await screen.findByRole('button', { name: 'Consultar na SEFAZ' }))
    await waitFor(() => expect(m.consultarNaSefaz).toHaveBeenCalledWith(NFCE_ID))
    await waitFor(() => expect(aoCancelada).toHaveBeenCalledWith(expect.objectContaining({ cancelada: true })))
    expect(aoFechar).toHaveBeenCalled()
  })

  test('FS-08 · consultar depois do 504: a SEFAZ ainda mostra autorizada, então o cancelamento não saiu e dá para tentar de novo', async () => {
    m.cancelar.mockResolvedValue({ status: 0, erro: 'Serviço fiscal indisponível. Tente de novo' })
    m.consultarNaSefaz.mockResolvedValue({ status: 200, situacao: 'autorizada', cstat: '100' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    const { aoCancelada } = abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    fireEvent.click(await screen.findByRole('button', { name: 'Consultar na SEFAZ' }))
    expect(await screen.findByText('A SEFAZ ainda mostra a NFC-e autorizada: o cancelamento não foi registrado. Pode tentar de novo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Consultar na SEFAZ' })).toBeNull()
    expect(botaoCancelar()).toBeEnabled()
    expect(aoCancelada).not.toHaveBeenCalled()
  })

  test('FS-08 · serviço fiscal sem resposta (rede, função fora do ar): manda consultar a SEFAZ e a janela fica aberta', async () => {
    m.cancelar.mockResolvedValue({ status: 0, erro: 'Serviço fiscal indisponível. Tente de novo' })
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    expect(await screen.findByText(/consulte a SEFAZ antes de tentar de novo/)).toBeInTheDocument()
    expect(botaoCancelar()).toBeEnabled()
  })

  test('FS-08 · Enter no motivo passa para a senha; Enter na senha cancela', async () => {
    abrir()
    await screen.findByText('Carla · Supervisor de caixa')
    const motivo = screen.getByLabelText('Motivo do cancelamento')
    fireEvent.change(motivo, { target: { value: MOTIVO } })
    fireEvent.keyDown(motivo, { key: 'Enter' })
    expect(screen.getByLabelText(/Senha/)).toHaveFocus()
    expect(m.cancelar).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Senha/), { target: { value: '4321' } })
    fireEvent.keyDown(screen.getByLabelText(/Senha/), { key: 'Enter' })
    await waitFor(() => expect(m.cancelar).toHaveBeenCalledWith(NFCE_ID, MOTIVO, TOKEN))
  })

  test('FS-08 · Esc e Voltar fecham sem cancelar', async () => {
    const { aoFechar } = abrir()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Voltar/ }))
    expect(aoFechar).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(2))
    expect(m.cancelar).not.toHaveBeenCalled()
  })

  test('FS-08 · clique duplo em Cancelar NFC-e manda um pedido só', async () => {
    let liberar: (v: dados.RespostaCancelamento) => void = () => undefined
    m.cancelar.mockImplementation(() => new Promise((r) => (liberar = r)))
    definirSessaoTeste({ perfil: 'gerente', permissoes: ['nfce.vender', 'fiscal.cancelar_nfce'] })
    abrir()
    escrever('Motivo do cancelamento', MOTIVO)
    fireEvent.click(botaoCancelar())
    fireEvent.click(await screen.findByRole('button', { name: /Cancelando/ })) // enquanto espera, o botão fica travado
    await waitFor(() => expect(m.cancelar).toHaveBeenCalledTimes(1))
    liberar({ status: 200, cancelada: true })
  })
})
