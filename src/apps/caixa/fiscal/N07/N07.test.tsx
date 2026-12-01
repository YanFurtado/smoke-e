import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import { ErroRpc } from '@/lib/rpc'
import * as dados from './dados'
import { explicar, formatarCampo, itemDoMotivo, motivoLimpo } from './explicacao'
import { NOTA, NFCE_ID, VENDA_ID } from './exemplo'
import { JanelaRejeicao } from './JanelaRejeicao'

vi.mock('./dados', async (orig) => ({
  ...(await orig<typeof import('./dados')>()),
  carregarNota: vi.fn(),
  emitirDeNovo: vi.fn(),
  abandonar: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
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
  render(<JanelaRejeicao aberta nfceId={NFCE_ID} aoFechar={aoFechar} aoAutorizada={aoAutorizada} aoAbandonada={aoAbandonada} {...props} />)
  return { aoFechar, aoAutorizada, aoAbandonada }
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
    expect(explicar('204', null).tentarDeNovo).toBe(true)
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

  test('FS-02 · Voltar à venda fecha sem mexer na nota', async () => {
    const { aoFechar } = abrir()
    await screen.findByTestId('n07-codigo')
    fireEvent.click(screen.getByRole('button', { name: /Voltar à venda/ }))
    expect(aoFechar).toHaveBeenCalled()
    expect(m.emitirDeNovo).not.toHaveBeenCalled()
  })
})
