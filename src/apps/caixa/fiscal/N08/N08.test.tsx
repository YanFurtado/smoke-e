import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import { NOTA as NOTA_REJEITADA } from '../N07/exemplo'
import * as n07 from '../N07/dados'
import * as dados from './dados'
import { DAVS, NFCE_ID, VENDA_NFCE_ID, detalheDav } from './exemplo'
import { JanelaImportarDav } from './JanelaImportarDav'
import { desfechoDaEmissao, formatarDocumento, juntarPagamentos } from './regras'

vi.mock('./dados', async (orig) => ({
  ...(await orig<typeof import('./dados')>()),
  listarDavsSemNota: vi.fn(),
  lerDav: vi.fn(),
  proximaDoTerminal: vi.fn(),
  importar: vi.fn(),
  nfceDaVenda: vi.fn(),
  emitir: vi.fn(),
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
}))
const m = vi.mocked(dados)
const m07 = vi.mocked(n07)

const AUTORIZADA = { status: 200, situacao: 'autorizada', chave: '26261100000000000000650010000048241381933372', danfe_path: 'PNZ/2026/11/x-danfe.pdf' }

beforeEach(() => {
  definirSessaoTeste({ perfil: 'operador_caixa', nome: 'Arthur', terminal: TERMINAL_01, permissoes: ['nfce.vender', 'venda.ver_emitidas', 'venda.importar_nfce'] })
  m.listarDavsSemNota.mockImplementation(async (_l, _t, busca) => structuredClone(DAVS).filter((d) => !busca || String(d.numero).includes(busca) || (d.cliente ?? 'consumidor').toLowerCase().includes(busca.toLowerCase())))
  m.lerDav.mockImplementation(async (id) => detalheDav(DAVS.find((d) => d.id === id)))
  m.proximaDoTerminal.mockResolvedValue({ serie: 1, numero: 4824 })
  m.importar.mockResolvedValue(VENDA_NFCE_ID)
  m.nfceDaVenda.mockResolvedValue({ id: NFCE_ID, serie: 1, numero: 4824 })
  m.emitir.mockResolvedValue(AUTORIZADA)
  m07.carregarNota.mockResolvedValue(structuredClone(NOTA_REJEITADA))
})
afterEach(() => vi.clearAllMocks())

function abrir(props: Partial<Parameters<typeof JanelaImportarDav>[0]> = {}) {
  const aoFechar = vi.fn()
  const aoImportada = vi.fn()
  const aoConcluir = vi.fn()
  render(<JanelaImportarDav aberta aoFechar={aoFechar} aoImportada={aoImportada} aoConcluir={aoConcluir} {...props} />)
  return { aoFechar, aoImportada, aoConcluir }
}
const emitirNfce = () => screen.getByRole('button', { name: /Emitir NFC-e/ })

describe('N08 · regras', () => {
  test('P1 · CPF e CNPJ com pontuação, pagamentos distintos na ordem', () => {
    expect(formatarDocumento('12345678909')).toBe('123.456.789-09')
    expect(formatarDocumento('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatarDocumento(null)).toBeNull()
    expect(juntarPagamentos([{ forma: 'Pix', ativo: true }, { forma: 'Dinheiro', ativo: true }, { forma: 'Pix', ativo: true }, { forma: 'Débito', ativo: false }])).toBe('Pix · Dinheiro')
  })

  test('P1 · o que fazer com a resposta do fiscal-emitir depois de importar', () => {
    expect(desfechoDaEmissao({ status: 200, situacao: 'autorizada' })).toEqual({ tipo: 'emitida', situacao: 'autorizada' })
    expect(desfechoDaEmissao({ status: 200, situacao: 'contingencia' })).toEqual({ tipo: 'emitida', situacao: 'contingencia' })
    expect(desfechoDaEmissao({ status: 200, situacao: 'rejeitada' })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 200, situacao: 'denegada' })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 422, codigo: 'cadastro', erros: ['item 5: NCM'] })).toEqual({ tipo: 'rejeicao', erros: ['item 5: NCM'] })
    expect(desfechoDaEmissao({ status: 504, situacao: 'sem_resposta' })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 0 })).toEqual({ tipo: 'rejeicao' })
    expect(desfechoDaEmissao({ status: 422, codigo: 'sem_certificado', erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado'] })).toEqual({ tipo: 'erro', mensagem: 'emissão bloqueada: certificado A1 não cadastrado' })
    expect(desfechoDaEmissao({ status: 502 }).tipo).toBe('erro')
  })
})

describe('N08 · Importar DAV no NFC-e', () => {
  test('P1 · lista os DAVs de hoje sem nota deste terminal e mostra o escolhido com a série e o número que a NFC-e vai receber', async () => {
    abrir()
    const lista = await screen.findByRole('grid', { name: 'DAVs de hoje sem nota' })
    await waitFor(() => expect(m.listarDavsSemNota).toHaveBeenCalledWith('loja-pnz', 'term-pnz-01', ''))
    expect(within(lista).getAllByRole('row')).toHaveLength(1 + DAVS.length)
    expect(screen.getByText('DAVs de hoje sem nota · Caixa de Arthur')).toBeInTheDocument()
    const det = await screen.findByTestId('n08-detalhe')
    await waitFor(() => expect(det).toHaveTextContent('DAV 004812'))
    expect(det).toHaveTextContent('Mariana Albuquerque')
    expect(det).toHaveTextContent('123.456.789-09')
    expect(det).toHaveTextContent('Itens7')
    expect(det).toHaveTextContent('Pix · Dinheiro')
    expect(det).toHaveTextContent('95,00')
    await waitFor(() => expect(det).toHaveTextContent('Vira' + 'série 1 · nº 4.824'))
    expect(m.proximaDoTerminal).toHaveBeenCalledWith('term-pnz-01')
  })

  test('P1 · busca por número ou cliente pede a lista de novo com o texto', async () => {
    abrir()
    await screen.findByRole('grid', { name: 'DAVs de hoje sem nota' })
    fireEvent.change(screen.getByLabelText('Número do DAV ou cliente'), { target: { value: 'Rafael' } })
    await waitFor(() => expect(m.listarDavsSemNota).toHaveBeenLastCalledWith('loja-pnz', 'term-pnz-01', 'Rafael'))
    await waitFor(() => expect(within(screen.getByRole('grid', { name: 'DAVs de hoje sem nota' })).getAllByRole('row')).toHaveLength(2))
    await waitFor(() => expect(screen.getByTestId('n08-detalhe')).toHaveTextContent('DAV 004805'))
  })

  test('P1 · escolher outro DAV mostra o detalhe dele', async () => {
    abrir()
    const lista = await screen.findByRole('grid', { name: 'DAVs de hoje sem nota' })
    fireEvent.click(within(lista).getByText('Rafael Coelho Nunes'))
    await waitFor(() => expect(screen.getByTestId('n08-detalhe')).toHaveTextContent('DAV 004805'))
    expect(m.lerDav).toHaveBeenLastCalledWith(DAVS[2].id)
  })

  test('P1/P12 · Emitir NFC-e importa o DAV no terminal, emite e, autorizada, avisa o caixa e a lista de trás', async () => {
    const { aoImportada, aoConcluir } = abrir()
    await screen.findByTestId('n08-detalhe')
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    await waitFor(() => expect(m.importar).toHaveBeenCalledWith(DAVS[0].id, 'term-pnz-01'))
    await waitFor(() => expect(m.nfceDaVenda).toHaveBeenCalledWith(VENDA_NFCE_ID))
    await waitFor(() => expect(m.emitir).toHaveBeenCalledWith(NFCE_ID))
    const pronta = await screen.findByTestId('n08-pronta')
    expect(pronta).toHaveTextContent('NFC-e série 1 · nº 4.824 autorizada')
    expect(pronta).toHaveTextContent('O DAV passou a "Importado"')
    expect(aoImportada).toHaveBeenCalledWith(expect.objectContaining({ vendaId: VENDA_NFCE_ID, nfceId: NFCE_ID, serie: 1, numero: 4824, situacao: 'autorizada', danfePath: 'PNZ/2026/11/x-danfe.pdf' }))
    expect(aoConcluir).toHaveBeenCalled()
  })

  test('P1 · em contingência a janela diz que a nota segue e será transmitida', async () => {
    m.emitir.mockResolvedValue({ status: 200, situacao: 'contingencia', chave: '2626', danfe_path: 'PNZ/x.pdf' })
    const { aoImportada } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByTestId('n08-pronta')).toHaveTextContent('emitida em contingência')
    expect(aoImportada).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'contingencia' }))
  })

  test('P1 · Abrir DANFE pede a URL assinada e abre na janela já aberta no clique', async () => {
    const aberta = { location: { href: '' }, close: vi.fn() }
    vi.stubGlobal('open', vi.fn(() => aberta as unknown as Window))
    m.urlDanfe.mockResolvedValue('https://storage.test/danfe.pdf')
    abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    await screen.findByTestId('n08-pronta')
    fireEvent.click(screen.getByRole('button', { name: /Abrir DANFE/ }))
    await waitFor(() => expect(aberta.location.href).toBe('https://storage.test/danfe.pdf'))
    expect(m.urlDanfe).toHaveBeenCalledWith(NFCE_ID)
    vi.unstubAllGlobals()
  })

  test('P15 · rejeitada pela SEFAZ: o DAV já é Importado e a N07 abre por cima (emitir de novo ou abandonar)', async () => {
    m.emitir.mockResolvedValue({ status: 200, situacao: 'rejeitada', cstat: '778' })
    const { aoConcluir, aoImportada } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByRole('dialog', { name: 'A SEFAZ rejeitou a NFC-e' })).toBeInTheDocument()
    expect(m07.carregarNota).toHaveBeenCalledWith(NFCE_ID)
    expect(screen.queryByRole('dialog', { name: 'Importar DAV no NFC-e' })).toBeNull()
    expect(aoConcluir).toHaveBeenCalled()
    expect(aoImportada).not.toHaveBeenCalled()
  })

  test('P15 · recusa de cadastro antes da SEFAZ: a N07 mostra a lista do serviço fiscal', async () => {
    m.emitir.mockResolvedValue({ status: 422, codigo: 'cadastro', erros: ['item 5 (Piteira): NCM com 8 dígitos é obrigatório'] })
    abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByTestId('n07-locais')).toHaveTextContent('NCM com 8 dígitos')
  })

  test('P15 · SEFAZ sem resposta (504): a NFC-e importada não fica solta, a N07 abre para ela (consultar ou emitir de novo)', async () => {
    m.emitir.mockResolvedValue({ status: 504, situacao: 'sem_resposta' })
    m07.carregarNota.mockResolvedValue({ ...structuredClone(NOTA_REJEITADA), situacao: 'pendente', cstat: null, xmotivo: null })
    const { aoConcluir } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByRole('dialog', { name: /SEFAZ/ })).toBeInTheDocument()
    expect(m07.carregarNota).toHaveBeenCalledWith(NFCE_ID)
    expect(screen.queryByRole('dialog', { name: 'Importar DAV no NFC-e' })).toBeNull()
    expect(aoConcluir).toHaveBeenCalled()
  })

  test('P15 · na N07, a SEFAZ autorizar depois (emitir de novo) conclui a importação', async () => {
    m.emitir.mockResolvedValue({ status: 200, situacao: 'rejeitada', cstat: '778' })
    m07.emitirDeNovo.mockResolvedValue({ status: 200, situacao: 'autorizada', chave: '2626', danfe_path: 'PNZ/x.pdf' })
    const { aoImportada, aoFechar } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    fireEvent.click(await screen.findByRole('button', { name: /Emitir de novo/ }))
    expect(await screen.findByTestId('n08-pronta')).toHaveTextContent('nº 4.824 autorizada')
    expect(aoImportada).toHaveBeenCalledWith(expect.objectContaining({ nfceId: NFCE_ID, situacao: 'autorizada', danfePath: 'PNZ/x.pdf' }))
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('P15 · na N07, abandonar volta o DAV a finalizado e fecha tudo', async () => {
    m.emitir.mockResolvedValue({ status: 200, situacao: 'rejeitada', cstat: '778' })
    m07.abandonar.mockResolvedValue()
    m07.listarAutorizadores.mockResolvedValue([])
    const { aoFechar, aoConcluir } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    fireEvent.click(await screen.findByRole('button', { name: 'Abandonar a venda' }))
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Cliente desistiu' } })
    fireEvent.click(screen.getByRole('button', { name: /Abandonar e cancelar a venda/ }))
    expect(await screen.findByTestId('n07-abandonada')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Entendi/ }))
    expect(aoFechar).toHaveBeenCalled()
    expect(aoConcluir).toHaveBeenCalled()
  })

  test('P1 · sem certificado ou transmissão desligada: avisa que a NFC-e foi criada e não enviada; tentar de novo só emite, não importa de novo', async () => {
    m.emitir.mockResolvedValueOnce({ status: 422, codigo: 'sem_certificado', erro: 'emissão bloqueada', erros: ['certificado A1 não cadastrado'] }).mockResolvedValueOnce(AUTORIZADA)
    abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByText(/A NFC-e 4.824 da série 1 foi criada, mas não foi enviada: emissão bloqueada: certificado A1 não cadastrado/)).toBeInTheDocument()
    const outraVez = screen.getByRole('button', { name: /Emitir de novo/ })
    expect(outraVez).toBeEnabled()
    fireEvent.click(outraVez)
    expect(await screen.findByTestId('n08-pronta')).toBeInTheDocument()
    expect(m.importar).toHaveBeenCalledTimes(1)
    expect(m.emitir).toHaveBeenCalledTimes(2)
    expect(m.emitir).toHaveBeenLastCalledWith(NFCE_ID)
  })

  test('P1 · o banco recusa a importação (DAV de outro caixa, caixa fechado): mostra o texto e não emite', async () => {
    m.importar.mockRejectedValue(new ErroRpc('nao_se_aplica', 'Só DAV finalizado pode ser importado'))
    const { aoConcluir } = abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByText('Só DAV finalizado pode ser importado')).toBeInTheDocument()
    expect(m.emitir).not.toHaveBeenCalled()
    expect(aoConcluir).not.toHaveBeenCalled()
    expect(emitirNfce()).toBeEnabled()
  })

  test('P1 · sem a permissão venda.importar_nfce quem recusa é o banco: a mensagem dele aparece e nada é emitido', async () => {
    definirSessaoTeste({ perfil: 'operador_caixa', nome: 'Arthur', terminal: TERMINAL_01, permissoes: ['nfce.vender'] })
    m.importar.mockRejectedValue(new ErroRpc('sem_permissao', 'Você não tem permissão para esta função'))
    abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    expect(await screen.findByText('Você não tem permissão para esta função')).toBeInTheDocument()
    expect(m.emitir).not.toHaveBeenCalled()
  })

  test('P1 · navegador sem terminal definido: avisa e não deixa emitir', async () => {
    definirSessaoTest_semTerminal()
    abrir()
    expect(await screen.findByText(/não tem terminal definido/)).toBeInTheDocument()
    expect(emitirNfce()).toBeDisabled()
    expect(m.listarDavsSemNota).not.toHaveBeenCalled()
  })

  test('P1 · lista vazia: diz que não há DAV sem nota neste caixa e não deixa emitir', async () => {
    m.listarDavsSemNota.mockResolvedValue([])
    abrir()
    expect(await screen.findByText('Nenhum DAV de hoje sem nota neste caixa')).toBeInTheDocument()
    expect(emitirNfce()).toBeDisabled()
  })

  test('P12 · aberta com um DAV (menu ⋯ dos DAVs emitidos): não lista, mostra só ele; DAV já importado não emite', async () => {
    m.lerDav.mockResolvedValue(detalheDav(DAVS[0], { situacao: 'importada', nfce: { id: NFCE_ID, serie: 1, numero: 4824, chave: null, protocolo: null, situacao: 'autorizada' } }))
    abrir({ vendaId: DAVS[0].id })
    expect(await screen.findByText('Este DAV já virou NFC-e')).toBeInTheDocument()
    expect(screen.getByText('Série 1 · nº 4.824')).toBeInTheDocument()
    expect(m.listarDavsSemNota).not.toHaveBeenCalled()
    expect(screen.queryByRole('grid')).toBeNull()
    expect(emitirNfce()).toBeDisabled()
  })

  test('P12 · aberta com um DAV finalizado: importa esse DAV', async () => {
    abrir({ vendaId: DAVS[2].id })
    await waitFor(() => expect(screen.getByTestId('n08-detalhe')).toHaveTextContent('DAV 004805'))
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    await waitFor(() => expect(m.importar).toHaveBeenCalledWith(DAVS[2].id, 'term-pnz-01'))
  })

  test('P1 · Enter confirma de onde estiver (busca) e Esc fecha sem importar nada', async () => {
    const { aoFechar } = abrir()
    await screen.findByTestId('n08-detalhe')
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.keyDown(screen.getByLabelText('Número do DAV ou cliente'), { key: 'Enter' })
    await waitFor(() => expect(m.importar).toHaveBeenCalledTimes(1))
    await screen.findByTestId('n08-pronta')
    expect(aoFechar).not.toHaveBeenCalled()
  })

  test('P1 · Esc fecha sem importar', async () => {
    const { aoFechar } = abrir()
    await screen.findByTestId('n08-detalhe')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(aoFechar).toHaveBeenCalled())
    expect(m.importar).not.toHaveBeenCalled()
  })

  test('P1 · clique duplo em Emitir NFC-e importa uma vez só', async () => {
    let liberar: (v: string) => void = () => undefined
    m.importar.mockImplementation(() => new Promise((r) => (liberar = r)))
    abrir()
    await waitFor(() => expect(emitirNfce()).toBeEnabled())
    fireEvent.click(emitirNfce())
    fireEvent.click(await screen.findByRole('button', { name: /Emitindo/ }))
    expect(m.importar).toHaveBeenCalledTimes(1)
    await act(async () => liberar(VENDA_NFCE_ID))
  })
})

function definirSessaoTest_semTerminal() {
  definirSessaoTeste({ perfil: 'operador_caixa', nome: 'Arthur', terminal: null, permissoes: ['nfce.vender', 'venda.importar_nfce'] })
}

