import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as dados from './dados'
import { DETALHE, NOTAS } from './exemplo'
import Tela from './Tela'

vi.mock('./dados', () => ({
  hojeNoServidor: vi.fn(),
  listarNotas: vi.fn(),
  detalheNota: vi.fn(),
  urlArquivo: vi.fn(),
  consultarSefaz: vi.fn(),
}))
const m = vi.mocked(dados)

function abrir() {
  return renderComRoteador(<Tela />, { url: '/caixa/nfce/notas', caminho: '/caixa/nfce/notas' })
}

beforeEach(() => {
  definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['nfce.vender'] })
  m.hojeNoServidor.mockResolvedValue('2026-11-24')
  m.listarNotas.mockResolvedValue(structuredClone(NOTAS))
  m.detalheNota.mockResolvedValue(structuredClone(DETALHE))
  m.urlArquivo.mockResolvedValue('https://storage.test/danfe.pdf')
})
afterEach(() => vi.clearAllMocks())

describe('N04 · Notas emitidas', () => {
  test('FS-08 · lista as NFC-e de hoje (data do servidor) com série, número, chave e situação', async () => {
    abrir()
    const lista = await screen.findByRole('region', { name: 'Lista de notas' })
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledWith('loja-pnz', '2026-11-24', '2026-11-24'))
    expect(await within(lista).findByText('1 · 4.823')).toBeInTheDocument()
    expect(screen.getByText(/Hoje, 24\/11\/2026 · Loja PNZ · séries 1 e 2/)).toBeInTheDocument()
    expect(within(lista).getAllByText('Consumidor não identificado').length).toBeGreaterThan(0)
    expect(within(lista).getByText('Em contingência')).toBeInTheDocument()
  })

  test('FS-08 · filtros com contagem e busca', async () => {
    abrir()
    const lista = await screen.findByRole('region', { name: 'Lista de notas' })
    await within(lista).findByText('1 · 4.823')
    fireEvent.click(screen.getByRole('radio', { name: /Canceladas/ }))
    expect(within(lista).getByText('1 · 4.820')).toBeInTheDocument()
    expect(within(lista).queryByText('1 · 4.823')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /Todas/ }))
    fireEvent.change(screen.getByLabelText('Buscar nota'), { target: { value: 'Tabacaria' } })
    expect(within(lista).getByText('1 · 4.821')).toBeInTheDocument()
    expect(within(lista).queryByText('1 · 4.823')).toBeNull()
  })

  test('FS-08 · detalhe mostra chave inteira, protocolo, pagamentos e CBS/IBS do item', async () => {
    abrir()
    const det = await screen.findByRole('region', { name: 'Detalhe da nota' })
    await waitFor(() => expect(det).toHaveTextContent('126260019482317'))
    expect(within(det).getByTestId('n04-chave')).toHaveTextContent('2626 1100 0000')
    expect(det).toHaveTextContent('Pix 45,00 · Dinheiro 60,00')
    expect(det).toHaveTextContent('CBS 0,9% 0,09 · IBS 0,1% 0,01')
    expect(det).toHaveTextContent('Tributos aproximados (IBPT)')
    expect(det).toHaveTextContent('− 5,00')
  })

  test('FS-08 · menu ⋯ abre o DANFE pela URL assinada; Cancelar fica desligado (N06)', async () => {
    const abrirJanela = vi.fn(() => ({ location: { href: '' }, close: vi.fn() }) as unknown as Window)
    vi.stubGlobal('open', abrirJanela)
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 4.823' }))
    const menu = screen.getByRole('menu', { name: 'Ações da nota' })
    expect(within(menu).getByRole('menuitem', { name: /Cancelar NFC-e/ })).toBeDisabled()
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Reimprimir DANFE/ }))
    await waitFor(() => expect(m.urlArquivo).toHaveBeenCalledWith(NOTAS[0].id, 'danfe'))
    expect(abrirJanela).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  test('FS-08 · nota rejeitada não tem DANFE nem XML para abrir', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.205' }))
    const menu = screen.getByRole('menu', { name: 'Ações da nota' })
    expect(within(menu).getByRole('menuitem', { name: /Reimprimir DANFE/ })).toBeDisabled()
    expect(within(menu).getByRole('menuitem', { name: /Abrir XML/ })).toBeDisabled()
  })

  test('FS-08 · consultar na SEFAZ chama a função e recarrega a lista', async () => {
    m.consultarSefaz.mockResolvedValue({ situacao: 'autorizada', motivo: 'Autorizado o uso da NF-e' })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.206' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Consultar na SEFAZ/ }))
    expect(await screen.findByText('SEFAZ: Autorizado o uso da NF-e')).toBeInTheDocument()
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledTimes(2))
  })
})
