import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { renderComRoteador } from '../../../../../tests/unit/utilitarios/render'
import { definirSessaoTeste } from '@/lib/sessao/testes'
import * as n05dados from '../N05/dados'
import * as n06dados from '../N06/dados'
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
// A N06 (Cancelar NFC-e) abre por cima da N04: o que ela pede ao banco e à função fiscal-cancelar é simulado aqui.
vi.mock('../N06/dados', async (orig) => ({
  ...(await orig<typeof import('../N06/dados')>()),
  agoraServidor: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
  cancelar: vi.fn(),
  prazoDaNota: vi.fn(),
}))
// A N05 (fila de contingência): aqui só o "Transmitir agora" da nota, que chama a função fiscal-transmitir.
vi.mock('../N05/dados', async (orig) => ({ ...(await orig<typeof import('../N05/dados')>()), transmitirAgora: vi.fn() }))
// A N08 (Importar DAV) tem testes próprios; aqui ela só diz que abriu e como fechou.
vi.mock('../N08', async () => {
  const { createElement } = await import('react')
  type Props = {
    aberta: boolean
    aoFechar: () => void
    aoImportada?: (r: { serie: number; numero: number; situacao: string }) => void
    aoConcluir?: () => void
  }
  return {
    JanelaImportarDav: ({ aberta, aoFechar, aoImportada, aoConcluir }: Props) =>
      aberta
        ? createElement(
            'div',
            { role: 'dialog', 'aria-label': 'Importar DAV no NFC-e' },
            createElement('button', { type: 'button', onClick: () => (aoConcluir?.(), aoImportada?.({ serie: 1, numero: 4824, situacao: 'autorizada' }), aoFechar()) }, 'Emitir NFC-e'),
          )
        : null,
  }
})
// A N03 (DANFE) tem testes próprios; aqui ela só diz de qual nota é e deixa voltar.
vi.mock('../N03', async () => {
  const { createElement } = await import('react')
  return {
    PreviaDanfe: ({ nfceId, aoFechar }: { nfceId: string; aoFechar: () => void }) =>
      createElement('section', { 'aria-label': 'DANFE da nota', 'data-nfce': nfceId }, createElement('button', { type: 'button', onClick: aoFechar }, 'Voltar')),
  }
})
const m = vi.mocked(dados)
const n06 = vi.mocked(n06dados)
const n05 = vi.mocked(n05dados)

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

  test('FS-08 · menu ⋯ abre o DANFE na N03 (não mais o PDF) e Voltar traz a lista de volta do jeito que estava', async () => {
    abrir()
    const lista = await screen.findByRole('region', { name: 'Lista de notas' })
    await within(lista).findByText('1 · 4.823')
    fireEvent.change(screen.getByLabelText('Buscar nota'), { target: { value: 'Tabacaria' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 4.821' }))
    fireEvent.click(within(screen.getByRole('menu', { name: 'Ações da nota' })).getByRole('menuitem', { name: /Reimprimir DANFE/ }))
    const danfe = await screen.findByRole('region', { name: 'DANFE da nota' })
    expect(danfe).toHaveAttribute('data-nfce', NOTAS[4].id)
    expect(screen.queryByRole('region', { name: 'Lista de notas' })).toBeNull()
    expect(m.urlArquivo).not.toHaveBeenCalled()
    fireEvent.click(within(danfe).getByRole('button', { name: 'Voltar' }))
    expect(await screen.findByRole('region', { name: 'Lista de notas' })).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar nota')).toHaveValue('Tabacaria')
  })

  test('FS-08 · Enter na nota selecionada reimprime o DANFE (N03)', async () => {
    abrir()
    await within(await screen.findByRole('region', { name: 'Lista de notas' })).findByText('1 · 4.823')
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(await screen.findByRole('region', { name: 'DANFE da nota' })).toHaveAttribute('data-nfce', NOTAS[0].id)
  })

  test('FS-08 · nota rejeitada não tem DANFE nem XML para abrir', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.205' }))
    const menu = screen.getByRole('menu', { name: 'Ações da nota' })
    expect(within(menu).getByRole('menuitem', { name: /Reimprimir DANFE/ })).toBeDisabled()
    expect(within(menu).getByRole('menuitem', { name: /Abrir XML/ })).toBeDisabled()
    expect(within(menu).getByRole('menuitem', { name: /Cancelar NFC-e/ })).toBeDisabled()
  })

  test('FS-08 · Cancelar NFC-e só vale em nota autorizada (cancelada e em contingência ficam desligados)', async () => {
    abrir()
    for (const [numero, habilitado] of [['4.823', true], ['4.820', false], ['1.206', false]] as const) {
      fireEvent.click(await screen.findByRole('button', { name: `Ações da NFC-e ${numero}` }))
      const item = within(screen.getByRole('menu', { name: 'Ações da nota' })).getByRole('menuitem', { name: /Cancelar NFC-e/ })
      if (habilitado) expect(item).toBeEnabled()
      else expect(item).toBeDisabled()
      fireEvent.keyDown(window, { key: 'Escape' })
    }
  })

  test('FS-08 · Cancelar NFC-e abre a N06 com a nota; cancelada, a lista recarrega e a tela avisa', async () => {
    n06.prazoDaNota.mockResolvedValue({ cancelavelAte: '2026-11-24T18:12:51-03:00', agora: '2026-11-24T17:59:51-03:00', prazoMin: 30, base: 'emissao' })
    n06.agoraServidor.mockResolvedValue('2026-11-24T17:59:51-03:00')
    n06.listarAutorizadores.mockResolvedValue([{ id: 'u-carla', nome: 'Carla', perfil: 'Supervisor de caixa' }])
    n06.pedirToken.mockResolvedValue('11111111-1111-4111-8111-111111111111')
    n06.cancelar.mockResolvedValue({ status: 200, cancelada: true, cstat: '135', protocolo: '1' })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 4.823' }))
    fireEvent.click(within(screen.getByRole('menu', { name: 'Ações da nota' })).getByRole('menuitem', { name: /Cancelar NFC-e/ }))
    const janela = await screen.findByRole('dialog', { name: 'Cancelar NFC-e 4.823' })
    expect(janela).toHaveTextContent('R$ 95,00')
    fireEvent.change(within(janela).getByLabelText('Motivo do cancelamento'), { target: { value: 'Cliente desistiu da compra e o Pix foi devolvido' } })
    await within(janela).findByText('Carla · Supervisor de caixa')
    fireEvent.change(within(janela).getByLabelText(/Senha/), { target: { value: '4321' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Cancelar NFC-e/ }))
    await waitFor(() => expect(n06.cancelar).toHaveBeenCalledWith(NOTAS[0].id, 'Cliente desistiu da compra e o Pix foi devolvido', '11111111-1111-4111-8111-111111111111'))
    expect(await screen.findByText('NFC-e 4.823 cancelada na SEFAZ. A venda não foi estornada: cancele a venda em DAVs emitidos.')).toBeInTheDocument()
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog', { name: /Cancelar NFC-e/ })).toBeNull()
  })

  test('FS-08 · consultar na SEFAZ chama a função e recarrega a lista', async () => {
    m.consultarSefaz.mockResolvedValue({ situacao: 'autorizada', motivo: 'Autorizado o uso da NF-e' })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.206' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Consultar na SEFAZ/ }))
    expect(await screen.findByText('SEFAZ: Autorizado o uso da NF-e')).toBeInTheDocument()
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledTimes(2))
  })

  test('N05 · o botão Fila de contingência leva à tela da fila (todas as notas em contingência, de qualquer dia)', async () => {
    const r = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Fila de contingência' }))
    await waitFor(() => expect(r.rotaAtual()).toBe('/caixa/nfce/contingencia'))
  })

  test('N05 · Transmitir agora: só no menu da nota em contingência; autorizada pela SEFAZ recarrega a lista', async () => {
    n05.transmitirAgora.mockResolvedValue({ tipo: 'autorizada', resposta: { situacao: 'autorizada', cstat: '100', motivo: 'Autorizado o uso da NF-e', protocolo: '1' } })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 4.823' }))
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Transmitir agora/ })).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.206' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Transmitir agora/ }))
    expect(await screen.findByText('NFC-e 1.206 autorizada pela SEFAZ')).toBeInTheDocument()
    expect(n05.transmitirAgora).toHaveBeenCalledWith(NOTAS[3].id)
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledTimes(2))
  })

  test('N05 · Transmitir agora: a SEFAZ recusa (a nota continua em contingência, fale com o contador) ou não responde (continua na fila)', async () => {
    n05.transmitirAgora.mockResolvedValueOnce({ tipo: 'recusada', resposta: { situacao: 'contingencia', cstat: '301', motivo: 'Rejeição: dados do emitente', protocolo: null, recusada: true } })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.206' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Transmitir agora/ }))
    expect(await screen.findByText(/A SEFAZ recusou a NFC-e 1.206: 301 · Rejeição: dados do emitente\. Ela continua em contingência: fale com o contador/)).toBeInTheDocument()
    n05.transmitirAgora.mockResolvedValueOnce({ tipo: 'sem_resposta', motivo: 'tempo esgotado' })
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da NFC-e 1.206' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Transmitir agora/ }))
    expect(await screen.findByText(/A SEFAZ ainda não respondeu: a NFC-e 1.206 continua na fila, dentro do prazo/)).toBeInTheDocument()
  })

  test('P12 · Importar DAV: só aparece com venda.importar_nfce; abre a N08 e, ao concluir, a lista recarrega e a tela avisa', async () => {
    abrir()
    await screen.findByRole('region', { name: 'Lista de notas' })
    expect(screen.queryByRole('button', { name: 'Importar DAV' })).toBeNull()
    cleanup()
    definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['nfce.vender', 'venda.importar_nfce'] })
    abrir()
    await screen.findByRole('region', { name: 'Lista de notas' })
    fireEvent.click(screen.getByRole('button', { name: 'Importar DAV' }))
    const janela = await screen.findByRole('dialog', { name: 'Importar DAV no NFC-e' })
    fireEvent.click(within(janela).getByRole('button', { name: 'Emitir NFC-e' }))
    expect(await screen.findByText('NFC-e 1 · 4.824 autorizada')).toBeInTheDocument()
    await waitFor(() => expect(m.listarNotas).toHaveBeenCalledTimes(3)) // a 1ª tela, a 2ª e a releitura depois da importação
    expect(screen.queryByRole('dialog', { name: 'Importar DAV no NFC-e' })).toBeNull()
  })
})
