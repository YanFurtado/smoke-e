import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { ErroRpc } from '@/lib/rpc'
import * as dados from './dados'
import { explicar, explicarDenegada, explicarSemResposta, formatarCampo, itemDoMotivo, motivoLimpo } from './explicacao'
import { NOTA, NFCE_ID, VENDA_ID } from './exemplo'
import { JanelaRejeicao } from './JanelaRejeicao'

vi.mock('./dados', async (orig) => ({
  ...(await orig<typeof import('./dados')>()),
  carregarNota: vi.fn(),
  emitirDeNovo: vi.fn(),
  emitirEmContingencia: vi.fn(),
  consultarNaSefaz: vi.fn(),
  abandonar: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
  tratarDenegada: vi.fn(),
  listarAdministradores: vi.fn(),
  pedirTokenAdministrador: vi.fn(),
}))
const m = vi.mocked(dados)

beforeEach(() => {
  definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['nfce.vender'] })
  m.carregarNota.mockResolvedValue(structuredClone(NOTA))
})
afterEach(() => vi.clearAllMocks())

function abrir(props: Partial<Parameters<typeof JanelaRejeicao>[0]> = {}) {
  const aoFechar = vi.fn()
  const aoAutorizada = vi.fn()
  const aoAbandonada = vi.fn()
  const aoDenegadaTratada = vi.fn()
  render(<JanelaRejeicao aberta nfceId={NFCE_ID} aoFechar={aoFechar} aoAutorizada={aoAutorizada} aoAbandonada={aoAbandonada} aoDenegadaTratada={aoDenegadaTratada} {...props} />)
  return { aoFechar, aoAutorizada, aoAbandonada, aoDenegadaTratada }
}

describe('N07 · explicação', () => {
  test('FS-02 · item e mensagem limpa a partir do xMotivo da SEFAZ', () => {
    expect(itemDoMotivo('Rejeição: Informado NCM inexistente [nItem:005]')).toBe(5)
    expect(motivoLimpo('Rejeição: Informado NCM inexistente [nItem:005]')).toBe('Informado NCM inexistente')
    expect(formatarCampo('ncm', '96140099')).toBe('9614.00.99')
    expect(formatarCampo('cest', '0400100')).toBe('04.001.00')
  })

  test('FS-02 · 778 explica o NCM e manda corrigir no HOST › Estoque com o código do produto', () => {
    const e = explicar('778', '007702')
    expect(e.campo).toBe('ncm')
    expect(e.oQueCorrigir[0]).toBe('Peça ao gerente para abrir HOST › Estoque › cadastro 007702, seção Fiscal')
    expect(explicar('9999', null).oQueCorrigir.length).toBeGreaterThan(0)
    expect(explicar('108', null).tentarDeNovo).toBe(true) // SEFAZ parada: reenviar resolve
    expect(explicar('204', null).tentarDeNovo).toBeUndefined() // duplicidade: reenviar não, consultar
    expect(explicar('539', null).oQueCorrigir.join(' ')).not.toMatch(/abandone/i)
  })
})

describe('N07 · explicação de denegada e de sem resposta', () => {
  test('FS-02 · denegada (301, 302, 303) não é caso de cadastro: suporte, sem tentar de novo', () => {
    for (const [cstat, trecho] of [['301', 'irregularidade fiscal da loja'], ['302', 'irregularidade fiscal do cliente'], ['303', 'não habilitado']] as const) {
      const e = explicarDenegada(cstat)
      expect(e.oQueAconteceu).toContain(trecho)
      expect(e.oQueAconteceu).toContain('emitir de novo não resolve')
      expect(e.suporte).toBe(true)
      expect(e.tentarDeNovo).toBeUndefined()
      expect(e.campo).toBeUndefined()
    }
    expect(explicarDenegada('110').oQueAconteceu).toContain('situação irregular')
  })

  test('FS-02 · sem resposta: com chave manda consultar a SEFAZ antes de emitir; sem chave só emitir de novo', () => {
    expect(explicarSemResposta(true).oQueCorrigir[0]).toContain('Consultar na SEFAZ')
    expect(explicarSemResposta(true).oQueAconteceu).toContain('pode ter sido autorizada')
    expect(explicarSemResposta(false).oQueCorrigir[0]).toContain('Emita de novo')
  })
})

describe('N07 · Rejeição da SEFAZ', () => {
  test('FS-02 · mostra código e mensagem, o item com o NCM errado, o que corrigir e o número reservado', async () => {
    abrir()
    expect(await screen.findByTestId('n07-codigo')).toHaveTextContent('778 – Informado NCM inexistente')
    expect(screen.getByText('Resposta da SEFAZ-PE às 17:42:52')).toBeInTheDocument()
    const item = screen.getByTestId('n07-item')
    expect(item).toHaveTextContent('Piteira de vidro Squadafum 6 mm')
    expect(item).toHaveTextContent('NCM 9614.00.99')
    expect(screen.getByText('Peça ao gerente para abrir HOST › Estoque › cadastro 007702, seção Fiscal')).toBeInTheDocument()
    expect(screen.getByText(/O número 4.823 da série 1 ficou reservado/)).toBeInTheDocument()
  })

  test('FS-02 · P15: Emitir de novo reemite a mesma NFC-e e, autorizada, avisa e fecha', async () => {
    m.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'autorizada', chave: '2626', danfe_path: 'PNZ/x.pdf' })
    const { aoAutorizada, aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    await waitFor(() => expect(m.emitirDeNovo).toHaveBeenCalledWith(NFCE_ID))
    await waitFor(() => expect(aoAutorizada).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'autorizada' })))
    expect(aoFechar).toHaveBeenCalled()
  })

  test('FS-02 · cadastro ainda errado (422): mostra a lista do serviço e não fecha', async () => {
    m.emitirDeNovo.mockResolvedValue({ status: 422, erros: ['item 5 (Piteira): NCM com 8 dígitos é obrigatório'], codigo: 'cadastro' })
    const { aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    expect(await screen.findByText('Ainda não dá para emitir: o cadastro continua com problema')).toBeInTheDocument()
    expect(screen.getByTestId('n07-locais')).toHaveTextContent('NCM com 8 dígitos')
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('FS-02 · recusa antes da SEFAZ vinda da venda', async () => {
    abrir({ recusaLocal: ['item 4 (Essência): CSOSN 500 pede CFOP 5405'] })
    expect(await screen.findByTestId('n07-codigo')).toHaveTextContent('Recusada antes de ir para a SEFAZ')
    expect(screen.getByTestId('n07-locais')).toHaveTextContent('CSOSN 500 pede CFOP 5405')
  })

  test('FS-02 · P15: abandonar pede motivo e senha do supervisor, cancela a venda e o número vai para inutilizar', async () => {
    m.abandonar.mockRejectedValueOnce(new ErroRpc('senha_supervisor', 'Pede a senha do supervisor')).mockResolvedValueOnce()
    m.listarAutorizadores.mockResolvedValue([{ id: 'u-ana', nome: 'Ana', perfil: 'Supervisor de caixa' }])
    m.pedirToken.mockResolvedValue('44444444-4444-4444-8444-444444444444')
    const { aoAbandonada } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Abandonar a venda' }))
    fireEvent.click(screen.getByRole('button', { name: /Abandonar e cancelar a venda/ }))
    expect(await screen.findByText('Informe o motivo')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Cliente desistiu' } })
    fireEvent.click(screen.getByRole('button', { name: /Abandonar e cancelar a venda/ }))
    const senha = await screen.findByRole('dialog', { name: /senha/i })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(m.pedirToken).toHaveBeenCalledWith('u-ana', '1234', expect.stringContaining('Cliente desistiu')))
    await waitFor(() => expect(m.abandonar).toHaveBeenLastCalledWith(VENDA_ID, 'Cliente desistiu', '44444444-4444-4444-8444-444444444444'))
    expect(await screen.findByTestId('n07-abandonada')).toHaveTextContent('O número 4.823 da série 1 não foi usado')
    expect(aoAbandonada).toHaveBeenCalledWith({ serie: 1, numero: 4823 })
  })

  test('FS-02 · revisão: NFC-e pendente (sem resposta da SEFAZ) não deixa abandonar; oferece Consultar na SEFAZ', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    abrir()
    expect(await screen.findByTestId('n07-codigo')).toHaveTextContent('Sem resposta da SEFAZ')
    expect(screen.getByRole('dialog', { name: 'NFC-e sem resposta da SEFAZ' })).toBeInTheDocument()
    expect(screen.getByText('A nota pode ter sido autorizada: consulte a SEFAZ antes de emitir de novo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeEnabled()
    // com chave a SEFAZ pode ter autorizado: cada reemissão sortearia outra chave e daria 539. Só depois de "não conhece".
    expect(screen.queryByRole('button', { name: /Emitir de novo/ })).toBeNull()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(m.emitirDeNovo).not.toHaveBeenCalled()
  })

  test('FS-02 · revisão: pendente com chave só libera Emitir de novo depois que a SEFAZ responde "não conhece a nota"', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    m.consultarNaSefaz.mockResolvedValueOnce({ status: 504, erro: 'sem resposta' }).mockResolvedValueOnce({ status: 200, situacao: 'nao_encontrada', cstat: '217' })
    abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    await screen.findByText('A SEFAZ não respondeu. Tente de novo em instantes')
    expect(screen.queryByRole('button', { name: /Emitir de novo/ })).toBeNull() // sem resposta não libera
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    expect(await screen.findByRole('button', { name: /Emitir de novo/ })).toBeEnabled()
    m.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'autorizada', chave: '2626' })
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    await waitFor(() => expect(m.emitirDeNovo).toHaveBeenCalledWith(NFCE_ID))
  })

  test('FS-02 · revisão: cStat 204 e 539 (a SEFAZ já tem o número) não deixam abandonar nem inutilizar; mandam consultar', async () => {
    for (const cstat of ['204', '539']) {
      m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), cstat, xmotivo: `Rejeição: Duplicidade de NF-e [chNFe:${NOTA.chave}]` })
      const { unmount } = render(<JanelaRejeicao aberta nfceId={NFCE_ID} aoFechar={vi.fn()} />)
      expect(await screen.findByTestId('n07-codigo')).toHaveTextContent(`${cstat} – `)
      expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeEnabled()
      expect(screen.getAllByText(/pode já estar autorizada/).length).toBeGreaterThan(0)
      expect(screen.queryByText(/abandone a venda/i)).toBeNull()
      unmount()
    }
  })

  test('FS-02 · revisão: o motivo vindo da venda (sem certificado, transmissão desligada, 403) aparece no alto da janela', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', chave: null, cstat: null, xmotivo: null })
    abrir({ motivoInicial: 'emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal' })
    expect(await screen.findByText('emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Emitir de novo/ })).toBeEnabled() // sem chave: nunca foi à SEFAZ
  })

  test('FS-02 · revisão: pendente sem chave (nunca chegou à SEFAZ) também não abandona e não tem o que consultar', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', chave: null, cstat: null, xmotivo: null })
    abrir()
    await screen.findByTestId('n07-codigo')
    expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Consultar na SEFAZ' })).toBeNull()
    expect(screen.getByRole('button', { name: /Emitir de novo/ })).toBeEnabled()
  })

  test('FS-02 · revisão: só a rejeitada (a SEFAZ respondeu que não) libera Abandonar a venda', async () => {
    abrir()
    await screen.findByTestId('n07-codigo')
    expect(screen.getByRole('button', { name: 'Abandonar a venda' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Consultar na SEFAZ' })).toBeNull()
  })

  test('FS-02 · revisão: reemissão sem resposta (504) deixa a nota pendente e tira o Abandonar da janela', async () => {
    m.emitirDeNovo.mockResolvedValue({ status: 504, situacao: 'sem_resposta' })
    m.carregarNota.mockResolvedValueOnce(structuredClone(NOTA)).mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    expect(await screen.findByText(/A SEFAZ não respondeu. Tente de novo em instantes/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull())
    expect(screen.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Emitir de novo/ })).toBeNull()
  })

  test('FS-02 · revisão: Consultar na SEFAZ, autorizada: avisa o caixa (sem DANFE) e fecha', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    m.consultarNaSefaz.mockResolvedValue({ status: 200, situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '126260000000009' })
    const { aoAutorizada, aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    await waitFor(() => expect(m.consultarNaSefaz).toHaveBeenCalledWith(NFCE_ID))
    await waitFor(() => expect(aoAutorizada).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'autorizada', chave: NOTA.chave, danfe_path: null })))
    expect(aoFechar).toHaveBeenCalled()
  })

  test('FS-02 · revisão: Consultar na SEFAZ, "não consta": diz que pode emitir de novo e continua sem liberar o abandono', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    m.consultarNaSefaz.mockResolvedValue({ status: 200, situacao: 'nao_encontrada', cstat: '217', motivo: 'NF-e não consta na base de dados da SEFAZ' })
    const { aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    expect(await screen.findByText('A SEFAZ não conhece esta NFC-e: pode emitir de novo, com o mesmo número')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('FS-02 · revisão: Consultar na SEFAZ sem resposta ou com a função fora do ar: mensagem e a janela fica', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
    m.consultarNaSefaz.mockResolvedValueOnce({ status: 504, erro: 'nfe-service sem resposta' })
    abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    expect(await screen.findByText('A SEFAZ não respondeu. Tente de novo em instantes')).toBeInTheDocument()
    m.consultarNaSefaz.mockResolvedValueOnce({ status: 403, erro: 'Você não tem permissão para esta função' })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar na SEFAZ' }))
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
  })

  test('FS-02 · revisão: resposta denegada na reemissão não vira "rejeitou de novo": mensagem de suporte, sem emitir nem abandonar', async () => {
    m.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'denegada', cstat: '301', motivo: 'Uso Denegado: Irregularidade fiscal do emitente' })
    m.carregarNota
      .mockResolvedValueOnce(structuredClone(NOTA))
      .mockResolvedValue({ ...structuredClone(NOTA), situacao: 'denegada', cstat: '301', xmotivo: 'Uso Denegado: Irregularidade fiscal do emitente' })
    const { aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    expect(await screen.findByText('A SEFAZ negou o uso da NFC-e (denegada): emitir de novo não resolve')).toBeInTheDocument()
    expect(screen.queryByText('A SEFAZ rejeitou de novo')).toBeNull()
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'A SEFAZ negou o uso da NFC-e' })).toBeInTheDocument())
    expect(screen.getByTestId('n07-codigo')).toHaveTextContent('301 – Uso Denegado: Irregularidade fiscal do emitente')
    expect(screen.getByText(/irregularidade fiscal da loja/)).toBeInTheDocument()
    expect(screen.getByText('Avise o suporte e o contador com o número da nota e o código da SEFAZ')).toBeInTheDocument()
    expect(screen.getByText(/foi usado pela SEFAZ nesta nota: não vai para a inutilização/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Emitir de novo/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Consultar na SEFAZ' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Voltar à venda/ }))
    expect(aoFechar).toHaveBeenCalled()
  })

  test('FS-02 · revisão: nota já denegada ao abrir: Enter não reemite', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'denegada', cstat: '302', xmotivo: 'Uso Denegado: Irregularidade fiscal do destinatário' })
    abrir()
    expect(await screen.findByTestId('n07-codigo')).toHaveTextContent('302 – Uso Denegado')
    expect(screen.getByText(/irregularidade fiscal do cliente/)).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(m.emitirDeNovo).not.toHaveBeenCalled()
  })

  test('FS-02 · ajustes 3: denegada tem saída pelo administrador (tratar_nfce_denegada): motivo, senha do administrador, venda cancelada e o número NÃO vai para a inutilização', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'denegada', cstat: '301', xmotivo: 'Uso Denegado: Irregularidade fiscal do emitente' })
    m.tratarDenegada.mockRejectedValueOnce(new ErroRpc('senha_administrador', 'Esta função pede a senha do administrador')).mockResolvedValueOnce()
    m.listarAdministradores.mockResolvedValue([{ id: 'u-adm', nome: 'Jean', perfil: 'Administrador' }])
    m.pedirTokenAdministrador.mockResolvedValue('55555555-5555-4555-8555-555555555555')
    const { aoDenegadaTratada, aoAbandonada } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar a venda (administrador)' }))
    expect(screen.getByText(/NÃO vai para a inutilização/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar a venda/ }))
    expect(await screen.findByText('Informe o motivo (pelo menos 5 caracteres)')).toBeInTheDocument()
    expect(m.tratarDenegada).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Denegada, suporte avisado' } })
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar a venda/ }))
    const senha = await screen.findByRole('dialog', { name: /senha do administrador/i })
    fireEvent.change(within(senha).getByLabelText(/Senha/), { target: { value: '1234' } })
    fireEvent.click(within(senha).getByRole('button', { name: /Autorizar/ }))
    await waitFor(() => expect(m.pedirTokenAdministrador).toHaveBeenCalledWith('u-adm', '1234', expect.stringContaining('Denegada, suporte avisado')))
    await waitFor(() => expect(m.tratarDenegada).toHaveBeenLastCalledWith(VENDA_ID, 'Denegada, suporte avisado', '55555555-5555-4555-8555-555555555555'))
    expect(await screen.findByTestId('n07-denegada-tratada')).toHaveTextContent('não vai para a inutilização')
    expect(aoDenegadaTratada).toHaveBeenCalledWith({ serie: 1, numero: 4823 })
    expect(aoAbandonada).not.toHaveBeenCalled()
  })

  test('FS-02 · ajustes 3: o banco recusa abandonar com nfce_duplicidade (a SEFAZ já tem o número): mostra o texto dele, volta à tela e relê a nota', async () => {
    m.abandonar.mockRejectedValue(new ErroRpc('nfce_duplicidade', 'A SEFAZ já tem uma nota com esta numeração (cStat 539): consulte a nota na SEFAZ antes de abandonar'))
    abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: 'Abandonar a venda' }))
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Cliente desistiu' } })
    fireEvent.click(screen.getByRole('button', { name: /Abandonar e cancelar a venda/ }))
    expect(await screen.findByText(/A SEFAZ já tem uma nota com esta numeração \(cStat 539\)/)).toBeInTheDocument()
    await waitFor(() => expect(m.carregarNota).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog', { name: /senha/i })).toBeNull()
  })

  test('FS-02 · ajustes 3: nfce_transmitindo (outra emissão em andamento) aparece como aviso, sem tratar como rejeição', async () => {
    m.emitirDeNovo.mockResolvedValue({ status: 422, erro: 'Esta NFC-e já está sendo transmitida. Aguarde a resposta ou consulte a nota na SEFAZ', codigo: 'nfce_transmitindo' })
    abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Emitir de novo/ }))
    expect(await screen.findByText('Esta NFC-e já está sendo transmitida. Aguarde a resposta ou consulte a nota na SEFAZ')).toBeInTheDocument()
    expect(screen.queryByText('Ainda não dá para emitir: o cadastro continua com problema')).toBeNull()
    await waitFor(() => expect(m.carregarNota).toHaveBeenCalledTimes(2))
  })

  test('FS-02 · ajustes 3: 204/539 chega como pendente (o serviço nunca devolve rejeitada): mostra a duplicidade, manda consultar e não deixa abandonar nem reemitir', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: '539', xmotivo: 'Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso' })
    abrir()
    expect(await screen.findByTestId('n07-codigo')).toHaveTextContent('539 – ')
    expect(screen.getByRole('dialog', { name: 'A SEFAZ já tem uma nota com este número' })).toBeInTheDocument()
    expect(screen.getAllByText(/pode já estar autorizada/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Abandonar a venda' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Emitir de novo/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Consultar na SEFAZ' })).toBeEnabled()
  })

  test('FS-02 · Voltar à venda fecha sem mexer na nota', async () => {
    const { aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Voltar à venda/ }))
    expect(aoFechar).toHaveBeenCalled()
    expect(m.emitirDeNovo).not.toHaveBeenCalled()
  })

  test('FS-06 · Emitir em contingência: DESLIGADO por padrão, o botão não clica e o motivo está escrito na tela', async () => {
    m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', chave: null, cstat: null, xmotivo: null })
    abrir()
    await screen.findByTestId('n07-codigo')
    const botao = screen.getByTestId('n07-contingencia')
    expect(botao).toBeDisabled()
    expect(screen.getByTestId('n07-contingencia-motivo')).toHaveTextContent(/Emissão em contingência desligada: o contador ainda não aprovou/)
    fireEvent.click(botao)
    expect(m.emitirEmContingencia).not.toHaveBeenCalled()
  })

  test('FS-06 · só a nota sem resposta (pendente) mostra o bloco; rejeitada e denegada não', async () => {
    abrir()
    await screen.findByTestId('n07-codigo')
    expect(screen.queryByTestId('n07-contingencia')).toBeNull()
  })

  describe('com a flag ligada (VITE_FISCAL_CONTINGENCIA_OFFLINE=ligada)', () => {
    beforeEach(() => vi.stubEnv('VITE_FISCAL_CONTINGENCIA_OFFLINE', 'ligada'))
    afterEach(() => vi.unstubAllEnvs())

    test('pendente sem chave: emite em contingência com o motivo da SEFAZ e entrega a nota à N02 (aoAutorizada)', async () => {
      m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', chave: null, cstat: null, xmotivo: null })
      m.emitirEmContingencia.mockResolvedValue({ status: 200, situacao: 'contingencia', chave: 'x', cstat: null, motivo: null, danfe_path: null })
      const { aoAutorizada, aoFechar } = abrir()
      await screen.findByTestId('n07-codigo')
      expect(screen.getByTestId('n07-contingencia-motivo')).toHaveTextContent('Emissão em contingência ligada')
      fireEvent.click(screen.getByTestId('n07-contingencia'))
      await waitFor(() => expect(m.emitirEmContingencia).toHaveBeenCalledWith(NFCE_ID, expect.stringMatching(/^SEFAZ-PE sem resposta no balcão/)))
      expect(m.emitirEmContingencia.mock.calls[0][1].length).toBeGreaterThanOrEqual(15)
      expect(m.emitirDeNovo).not.toHaveBeenCalled()
      await waitFor(() => expect(aoAutorizada).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'contingencia' })))
      expect(aoFechar).toHaveBeenCalled()
    })

    test('pendente COM chave: a SEFAZ pode ter autorizado, então nada de contingência antes de consultar (P15)', async () => {
      m.carregarNota.mockResolvedValue({ ...structuredClone(NOTA), situacao: 'pendente', cstat: null, xmotivo: null })
      abrir()
      await screen.findByTestId('n07-codigo')
      expect(screen.getByTestId('n07-contingencia')).toBeDisabled()
      expect(screen.getByTestId('n07-contingencia-motivo')).toHaveTextContent('Consulte a SEFAZ antes: a nota pode já estar autorizada.')
    })
  })
})
