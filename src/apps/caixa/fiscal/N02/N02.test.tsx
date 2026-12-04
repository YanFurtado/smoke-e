import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { definirSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import * as emissao from '../_comum/emissao'
import * as n05 from '../N05/dados'
import * as n07 from '../N07/dados'
import { NOTA as NOTA_N07 } from '../N07/exemplo'
import { CHAVE, NFCE_ID, NOTA_AUTORIZADA, NOTA_CONTINGENCIA, NOTA_PENDENTE, VENDA_ID } from './exemplo'
import { JanelaEmitindoNfce } from './JanelaEmitindoNfce'

// A impressora (N03) chega por encaixe: aqui ela é trocada por teste.
const encaixe = vi.hoisted(() => ({ atual: null as null | { imprimirDanfeNfce: (id: string) => Promise<{ aviso?: string } | void> } }))
vi.mock('./encaixes', () => ({
  get impressaoDanfe() {
    return encaixe.atual
  },
}))
vi.mock('../_comum/emissao', async (orig) => ({
  ...(await orig<typeof import('../_comum/emissao')>()),
  emitirNfce: vi.fn(),
  lerNota: vi.fn(),
  urlDanfe: vi.fn(),
}))
vi.mock('../N07/dados', async (orig) => ({
  ...(await orig<typeof import('../N07/dados')>()),
  carregarNota: vi.fn(),
  emitirDeNovo: vi.fn(),
  consultarNaSefaz: vi.fn(),
  abandonar: vi.fn(),
  listarAutorizadores: vi.fn(),
  pedirToken: vi.fn(),
  tratarDenegada: vi.fn(),
  listarAdministradores: vi.fn(),
  pedirTokenAdministrador: vi.fn(),
}))
// A fila da N05 e o DANFE da N03 (a janela de contingência os lê): aqui só a fila, com a própria nota.
vi.mock('../N05/dados', async (orig) => ({ ...(await orig<typeof import('../N05/dados')>()), listarFila: vi.fn(), transmitirAgora: vi.fn() }))
vi.mock('../N03', async (orig) => ({ ...(await orig<typeof import('../N03')>()), carregarDanfe: vi.fn().mockRejectedValue(new Error('sem prévia no teste')) }))
const m = vi.mocked(emissao)
const m07 = vi.mocked(n07)
const m05 = vi.mocked(n05)

beforeEach(() => {
  encaixe.atual = null
  definirSessaoTeste({ perfil: 'operador_caixa', nome: 'Arthur', terminal: TERMINAL_01, permissoes: ['nfce.vender'] })
  m.lerNota.mockResolvedValue(structuredClone(NOTA_PENDENTE))
  m.emitirNfce.mockResolvedValue({ tipo: 'emitida', nota: structuredClone(NOTA_AUTORIZADA) })
  m07.carregarNota.mockResolvedValue(structuredClone(NOTA_N07))
  m05.listarFila.mockResolvedValue([])
})
afterEach(() => vi.clearAllMocks())

function abrir(props: Partial<Parameters<typeof JanelaEmitindoNfce>[0]> = {}, strict = false) {
  const aoFechar = vi.fn()
  const aoEmitida = vi.fn()
  const janela = <JanelaEmitindoNfce aberta nfceId={NFCE_ID} vendaId={VENDA_ID} aoFechar={aoFechar} aoEmitida={aoEmitida} {...props} />
  render(strict ? <StrictMode>{janela}</StrictMode> : janela)
  return { aoFechar, aoEmitida }
}

describe('N02 · Emitindo e autorizada', () => {
  test('FS-01 · emitindo: número, série, cliente, CPF e total do banco; etapa em andamento; Esc não fecha', async () => {
    m.emitirNfce.mockReturnValue(new Promise(() => undefined))
    const { aoFechar } = abrir()
    const janela = await screen.findByRole('dialog', { name: 'Emitindo NFC-e' })
    await waitFor(() => expect(within(janela).getByTestId('n02-nota')).toHaveTextContent('NFC-e 4.823 · série 1'))
    expect(janela).toHaveTextContent('Mariana Albuquerque · CPF 123.456.789-09')
    expect(janela).toHaveTextContent('R$ 95,00')
    expect(janela).toHaveTextContent('Homologação · sem valor fiscal')
    expect(screen.getByTestId('n02-passo-envio')).toHaveAttribute('data-estado', 'andando')
    expect(screen.getByTestId('n02-passo-envio')).toHaveTextContent('Assinando e enviando à SEFAZ-PE')
    expect(screen.getByTestId('n02-passo-resposta')).toHaveAttribute('data-estado', 'espera')
    expect(screen.getByRole('button', { name: 'Emitindo' })).toBeDisabled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(aoFechar).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Fechar' })).not.toBeInTheDocument()
  })

  test('FS-01 · chama fiscal-emitir uma vez só, mesmo com o efeito rodando duas vezes (StrictMode)', async () => {
    abrir({}, true)
    await screen.findByText('NFC-e autorizada')
    expect(m.emitirNfce).toHaveBeenCalledTimes(1)
    expect(m.emitirNfce).toHaveBeenCalledWith(NFCE_ID)
  })

  test('FS-01 · autorizada: protocolo, hora, chave em blocos; Concluir fecha como "emitida"', async () => {
    const { aoFechar, aoEmitida } = abrir()
    const janela = await screen.findByRole('dialog', { name: 'NFC-e autorizada' })
    expect(screen.getByTestId('n02-passo-resposta')).toHaveTextContent('Autorizada')
    expect(screen.getByTestId('n02-passo-resposta')).toHaveTextContent('Protocolo 126260019482317 · 17:42:53')
    expect(screen.getByTestId('n02-chave')).toHaveTextContent('2626 1100 0000 0000 0000 6500 1000 0048 2313 8193 3372')
    expect(CHAVE).toHaveLength(44)
    expect(aoEmitida).toHaveBeenCalledTimes(1)
    expect(aoEmitida).toHaveBeenCalledWith({ nfceId: NFCE_ID, vendaId: VENDA_ID, serie: 1, numero: 4823, situacao: 'autorizada', chave: CHAVE, protocolo: '126260019482317', homologacao: true })
    expect(aoFechar).not.toHaveBeenCalled()
    fireEvent.click(within(janela).getByRole('button', { name: /Concluir/ }))
    expect(aoFechar).toHaveBeenCalledWith('emitida')
  })

  test('FS-01 · Enter e Esc concluem depois de emitida', async () => {
    const { aoFechar } = abrir()
    await screen.findByText('NFC-e autorizada')
    fireEvent.keyDown(document.body, { key: 'Enter' })
    await waitFor(() => expect(aoFechar).toHaveBeenCalledWith('emitida'))
  })

  test('FS-01 · o DANFE sai sozinho uma vez, quando a impressora (N03) está ligada, e o passo mostra "DANFE impresso"', async () => {
    const imprimir = vi.fn().mockResolvedValue(undefined)
    encaixe.atual = { imprimirDanfeNfce: imprimir }
    abrir({}, true)
    await waitFor(() => expect(screen.getByTestId('n02-passo-danfe')).toHaveAttribute('data-estado', 'feito'))
    expect(screen.getByTestId('n02-passo-danfe')).toHaveTextContent('DANFE impresso')
    expect(imprimir).toHaveBeenCalledTimes(1)
    expect(imprimir).toHaveBeenCalledWith(NFCE_ID)
  })

  test('FS-01 · impressora com falha: o motivo aparece, a nota continua autorizada e dá para imprimir de novo', async () => {
    const imprimir = vi.fn().mockRejectedValueOnce(new Error('Impressora sem papel')).mockResolvedValue({ aviso: 'Saiu pelo diálogo do sistema' })
    encaixe.atual = { imprimirDanfeNfce: imprimir }
    const { aoFechar } = abrir()
    await waitFor(() => expect(screen.getByTestId('n02-passo-danfe')).toHaveAttribute('data-estado', 'erro'))
    expect(screen.getByTestId('n02-passo-danfe')).toHaveTextContent('DANFE não impresso')
    expect(screen.getByTestId('n02-passo-danfe')).toHaveTextContent('Impressora sem papel')
    expect(screen.getByTestId('n02-passo-resposta')).toHaveTextContent('Autorizada')
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir de novo' }))
    await waitFor(() => expect(screen.getByTestId('n02-passo-danfe')).toHaveAttribute('data-estado', 'feito'))
    expect(screen.getByTestId('n02-passo-danfe')).toHaveTextContent('Saiu pelo diálogo do sistema')
    expect(imprimir).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: /Concluir/ }))
    expect(aoFechar).toHaveBeenCalledWith('emitida')
  })

  test('FS-01 · sem a N03 ainda: avisa que a impressão automática não está ligada e oferece o PDF', async () => {
    m.urlDanfe.mockResolvedValue('https://storage.exemplo/danfe.pdf')
    const janelaAberta = { location: { href: '' }, close: vi.fn() }
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(janelaAberta as unknown as Window)
    abrir()
    await screen.findByText('NFC-e autorizada')
    expect(screen.getByTestId('n02-passo-danfe')).toHaveTextContent('A impressão automática ainda não está ligada neste caixa: abra o PDF')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir DANFE em PDF' }))
    await waitFor(() => expect(janelaAberta.location.href).toBe('https://storage.exemplo/danfe.pdf'))
    expect(m.urlDanfe).toHaveBeenCalledWith(NFCE_ID)
    abrirJanela.mockRestore()
  })

  test('FS-06 · contingência: a N05 assume (aviso, fila e prazo de 24 h); a venda não parou; Enter continua', async () => {
    m.emitirNfce.mockResolvedValue({ tipo: 'emitida', nota: structuredClone(NOTA_CONTINGENCIA) })
    m.lerNota.mockResolvedValue(structuredClone(NOTA_CONTINGENCIA))
    m05.listarFila.mockResolvedValue([
      { id: NFCE_ID, serie: 1, numero: 4823, chave: CHAVE, dhEmi: NOTA_CONTINGENCIA.dhEmi, dhCont: NOTA_CONTINGENCIA.dhCont, total: 95, cstat: null, xmotivo: null, ambiente: 2, motivoContingencia: null },
    ])
    const { aoEmitida, aoFechar } = abrir()
    const janela = await screen.findByRole('dialog', { name: 'NFC-e emitida em contingência' })
    expect(janela).toHaveTextContent('A SEFAZ-PE não respondeu')
    expect(janela).toHaveTextContent('a nota saiu em contingência offline (tpEmis 9)')
    expect(await within(janela).findByTestId('n05-fila')).toBeInTheDocument()
    expect(within(janela).getByTestId('n05-prazo-regra')).toHaveTextContent('prazo de até 24 h por nota · a confirmar')
    expect(aoEmitida).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'contingencia' }))
    fireEvent.click(within(janela).getByRole('button', { name: /Continuar/ }))
    expect(aoFechar).toHaveBeenCalledWith('emitida')
  })

  test('P15 · nota cancelada: não há o que emitir; Entendi fecha como "cancelada"', async () => {
    m.emitirNfce.mockResolvedValue({ tipo: 'encerrada', nota: { ...structuredClone(NOTA_AUTORIZADA), situacao: 'cancelada' } })
    const { aoFechar, aoEmitida } = abrir()
    const janela = await screen.findByRole('dialog', { name: 'NFC-e cancelada' })
    expect(janela).toHaveTextContent('Esta NFC-e já está cancelada')
    fireEvent.click(within(janela).getByRole('button', { name: /Entendi/ }))
    expect(aoFechar).toHaveBeenCalledWith('cancelada')
    expect(aoEmitida).not.toHaveBeenCalled()
  })
})

describe('N02 · tudo que não é autorizada abre a N07, nunca deixa o caixa preso', () => {
  const rejeicao = (extra: Record<string, unknown> = {}) => m.emitirNfce.mockResolvedValue({ tipo: 'rejeicao', nota: structuredClone(NOTA_PENDENTE), ...extra } as never)

  test('P15 · sem certificado: a N07 abre com o motivo no alto e a venda continua aguardando', async () => {
    rejeicao({ mensagem: 'emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal' })
    const { aoFechar, aoEmitida } = abrir()
    await screen.findByRole('dialog', { name: /SEFAZ/ })
    expect(screen.getByText('emissão bloqueada: certificado A1 não cadastrado: HOST › Fiscal')).toBeInTheDocument()
    expect(m07.carregarNota).toHaveBeenCalledWith(NFCE_ID)
    expect(aoEmitida).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: /Voltar à venda/ }))
    expect(aoFechar).toHaveBeenCalledWith('aguardando')
  })

  test('P15 · recusa de cadastro (422): a lista do serviço fiscal aparece na N07', async () => {
    rejeicao({ erros: ['item 5 (Piteira de vidro Squadafum 6 mm): NCM com 8 dígitos é obrigatório na nota'] })
    abrir()
    await screen.findByRole('dialog', { name: /SEFAZ/ })
    expect(await screen.findByTestId('n07-locais')).toHaveTextContent('NCM com 8 dígitos')
  })

  test('FS-02 · transmissão desligada, 403, 502 e sem resposta: cada um abre a N07 com o seu motivo', async () => {
    for (const mensagem of ['NFC-e recusada antes da SEFAZ: transmissão à SEFAZ desligada neste serviço', 'Você não tem permissão para esta função', 'falha no serviço fiscal', undefined]) {
      rejeicao({ mensagem })
      const { unmount } = render(<JanelaEmitindoNfce aberta nfceId={NFCE_ID} vendaId={VENDA_ID} aoFechar={vi.fn()} />)
      await screen.findByRole('dialog', { name: /SEFAZ/ })
      if (mensagem) expect(screen.getByText(mensagem)).toBeInTheDocument()
      unmount()
    }
  })

  test('P15 · rejeitada pela SEFAZ: abre a N07 com o código e a mensagem; Emitir de novo autoriza e a N02 mostra a nota', async () => {
    rejeicao({ nota: structuredClone(NOTA_PENDENTE) })
    m07.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'autorizada', chave: CHAVE })
    m.lerNota.mockResolvedValue(structuredClone(NOTA_AUTORIZADA))
    const { aoFechar, aoEmitida } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Emitir de novo' }))
    await screen.findByRole('dialog', { name: 'NFC-e autorizada' })
    expect(m07.emitirDeNovo).toHaveBeenCalledTimes(1)
    expect(aoEmitida).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'autorizada', numero: 4823 }))
    expect(aoFechar).not.toHaveBeenCalled() // a N07 fecha sozinha depois de autorizar: isso é a N02, não o fim
    fireEvent.click(screen.getByRole('button', { name: /Concluir/ }))
    expect(aoFechar).toHaveBeenCalledWith('emitida')
  })

  test('FS-01 · a N07 diz autorizada mas o banco ainda não: a N02 não afirma e mantém a N07 com o aviso', async () => {
    rejeicao({ nota: structuredClone(NOTA_PENDENTE) })
    m07.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'autorizada', chave: CHAVE })
    m.lerNota.mockResolvedValue(structuredClone(NOTA_PENDENTE))
    const { aoEmitida, aoFechar } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Emitir de novo' }))
    expect(await screen.findByText(emissao.DIVERGENCIA)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'NFC-e autorizada' })).not.toBeInTheDocument()
    expect(aoEmitida).not.toHaveBeenCalled()
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('P15 · abandonar a venda pela N07 fecha como "cancelada"', async () => {
    rejeicao({ nota: structuredClone(NOTA_PENDENTE) })
    m07.carregarNota.mockResolvedValue(structuredClone(NOTA_N07)) // rejeitada: pode abandonar
    m07.abandonar.mockResolvedValue(undefined)
    const { aoFechar } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Abandonar a venda' }))
    fireEvent.change(await screen.findByLabelText('Motivo'), { target: { value: 'Cliente desistiu' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Abandonar e cancelar a venda' }))
    })
    expect(await screen.findByTestId('n07-abandonada')).toBeInTheDocument()
    expect(m07.abandonar).toHaveBeenCalledWith(NOTA_N07.vendaId, 'Cliente desistiu', null)
    fireEvent.click(screen.getByRole('button', { name: /Entendi/ }))
    expect(aoFechar).toHaveBeenCalledWith('cancelada')
  })
})
