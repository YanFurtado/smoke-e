// N01 · Venda no cupom fiscal: a D04 em /caixa/nfce, com o banco em memória da D04 (servidor-falso.ts). A emissão (N02) tem testes próprios:
// aqui ela é uma janela de mentira que só diz como fechou. Prova o que a N01 acrescenta: a permissão, o cupom fiscal, o CPF na nota, a N02
// no lugar da D10 e o caminho para retomar as vendas que aguardam a SEFAZ.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { definirSessaoTeste, LOJA_PNZ, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import VendaEmAndamento from '@/apps/caixa/venda/D04/Tela'
import { criarServidorFalso, type ServidorFalso } from '@/apps/caixa/venda/D04/servidor-falso'
import * as dados from './dados'
import type { VendaAguardando } from './regras'
import rota from './rota'
import VendaNoCupomFiscal from './Tela'

const estado = vi.hoisted(() => ({ srv: null as unknown as ServidorFalso }))
vi.mock('@/lib/rpc', async (original) => {
  const real = await original<typeof import('@/lib/rpc')>()
  const { rpcFalso } = await import('@/apps/caixa/venda/D04/rpc-falso')
  const { buscaFalsa, fichaDe } = await import('@/apps/caixa/clientes/D13/dados-teste')
  const falso = rpcFalso(() => estado.srv)
  return {
    ...real,
    ...falso,
    buscarClientes: async ({ p_texto }: { p_texto: string }) => buscaFalsa(p_texto),
    fichaCliente: async ({ p_cliente_id }: { p_cliente_id: string }) => fichaDe(p_cliente_id),
    definirClienteVenda: async ({ p_venda_id, p_cliente_id }: { p_venda_id: string; p_cliente_id: string | null }) =>
      estado.srv.definirCliente(p_venda_id, p_cliente_id ? { id: p_cliente_id, nome: 'Mariana Albuquerque', documento: '123.456.789-09' } : null),
  }
})
vi.mock('@/apps/caixa/venda/D04/banco', async (original) => ({ ...(await original<typeof import('@/apps/caixa/venda/D04/banco')>()), assinarLoja: () => () => {} }))
vi.mock('@/lib/dispositivos', async (original) => ({ ...(await original<typeof import('@/lib/dispositivos')>()), abrirGavetaSeDinheiro: vi.fn().mockResolvedValue('aberta'), imprimir: vi.fn() }))
vi.mock('./dados', () => ({ proximaDoTerminal: vi.fn(), listarAguardando: vi.fn(), definirCpf: vi.fn() }))
// A N02 tem testes próprios (N02.test.tsx); aqui ela só mostra com que nota abriu e deixa o teste dizer como fechou.
vi.mock('../N02', async () => {
  const { createElement } = await import('react')
  type Props = {
    nfceId: string
    vendaId: string
    aoEmitida?: (r: { serie: number; numero: number; situacao: string }) => void
    aoFechar: (como: string) => void
  }
  return {
    JanelaEmitindoNfce: ({ nfceId, vendaId, aoEmitida, aoFechar }: Props) =>
      createElement(
        'div',
        { role: 'dialog', 'aria-label': 'Emitindo NFC-e', 'data-nfce': nfceId, 'data-venda': vendaId },
        createElement('button', { type: 'button', onClick: () => (aoEmitida?.({ serie: 1, numero: 1, situacao: 'autorizada' }), aoFechar('emitida')) }, 'Autorizada'),
        createElement('button', { type: 'button', onClick: () => (aoEmitida?.({ serie: 1, numero: 1, situacao: 'contingencia' }), aoFechar('emitida')) }, 'Contingência'),
        createElement('button', { type: 'button', onClick: () => aoFechar('aguardando') }, 'Voltar à venda'),
        createElement('button', { type: 'button', onClick: () => aoFechar('cancelada') }, 'Abandonar'),
      ),
  }
})

const m = vi.mocked(dados)
const T1 = TERMINAL_01.id
const cpfs: Record<string, string | null> = {}

const PENDENTES: VendaAguardando[] = [
  { vendaId: 'v-a', nfceId: 'n-a', serie: 1, numero: 4820, total: 95, situacao: 'pendente', chave: null, cstat: null, xmotivo: null, atualizadoEm: '2026-12-01T13:05:00Z', cliente: null },
  {
    vendaId: 'v-b',
    nfceId: 'n-b',
    serie: 1,
    numero: 4821,
    total: 40,
    situacao: 'rejeitada',
    chave: '26261100000000000000650010000048211381933372',
    cstat: '778',
    xmotivo: 'Rejeição: Informado NCM inexistente [nItem:005]',
    atualizadoEm: '2026-12-01T13:09:00Z',
    cliente: 'Mariana Albuquerque',
  },
]

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar(inicio = '/caixa/nfce') {
  return render(
    <MemoryRouter initialEntries={[inicio]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date('2026-12-01T13:00:00Z'))} situacaoCaixa="aberto" />}>
          <Route index element={<p>CAIXA LIVRE</p>} />
          <Route path="venda" element={<VendaEmAndamento />} />
          <Route path="nfce" element={<VendaNoCupomFiscal />} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

const esperar = async (vezes = 4) => {
  for (let i = 0; i < vezes; i++) await act(async () => {})
}
const tecla = async (key: string) => {
  fireEvent.keyDown(document.body, { key })
  await esperar(6)
}
const janelaPagamento = () => screen.getByRole('dialog', { name: 'Formas de pagamento' })
const emissao = () => screen.findByRole('dialog', { name: 'Emitindo NFC-e' })
/** O aviso da venda (Aviso de @/ui, role=status); o rodapé também tem um status (Servidor conectado). */
const avisoDaTela = () => screen.getAllByRole('status').find((e) => /NFC-e/.test(e.textContent ?? ''))!

/** Venda NFC-e de R$ 100,00 no terminal 01. */
function vendaNfceDe100() {
  const v = estado.srv.abrirVenda(T1, 'nfce')
  for (const [p, q] of [
    ['p-6264', 2],
    ['p-4120', 1],
    ['p-2210', 1],
    ['p-5514', 2],
    ['p-7702', 1],
  ] as [string, number][])
    estado.srv.lancar(v, p, q)
  return v
}

/** F3, dinheiro, Finalizar. */
async function pagarEFinalizar(dinheiro: string) {
  await tecla('F3')
  const janela = janelaPagamento()
  await within(janela).findByRole('option', { name: 'Dinheiro' })
  const forma = within(janela).getByRole('combobox', { name: 'Forma' }) as HTMLSelectElement
  const opcao = within(forma).getByRole('option', { name: /^Dinheiro/ }) as HTMLOptionElement
  fireEvent.change(forma, { target: { value: opcao.value } })
  const valor = within(janela).getByRole('textbox', { name: 'Valor' })
  fireEvent.change(valor, { target: { value: dinheiro } })
  fireEvent.keyDown(valor, { key: 'Enter' })
  await esperar()
  fireEvent.click(within(janela).getByRole('button', { name: /Finalizar/ }))
  await esperar(8)
}

beforeEach(() => {
  estado.srv = criarServidorFalso()
  for (const k of Object.keys(cpfs)) delete cpfs[k]
  const detalhe = estado.srv.detalhe.bind(estado.srv)
  estado.srv.detalhe = (id: string) => {
    const d = detalhe(id)
    return { ...d, cpf_na_nota: id in cpfs ? cpfs[id] : d.cpf_na_nota }
  }
  m.proximaDoTerminal.mockReset().mockResolvedValue({ serie: 1, numero: 4823 })
  m.listarAguardando.mockReset().mockResolvedValue([])
  m.definirCpf.mockReset().mockImplementation(async (vendaId, documento) => {
    cpfs[vendaId] = documento
  })
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender', 'nfce.vender'] })
  try {
    sessionStorage.clear()
  } catch {
    /* sem armazenamento */
  }
})
afterEach(() => reiniciarSessaoTeste())

describe('N01 · Venda no cupom fiscal', () => {
  it('rota: /caixa/nfce, código N01, só nfce.vender', () => {
    expect(rota).toMatchObject({ codigo: 'N01', app: 'caixa', caminho: 'nfce', permissao: 'nfce.vender' })
  })

  it('sem nfce.vender: recusa na tela, não abre venda nem lê o terminal (quem só tem caixa.vender vende no DAV)', async () => {
    definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', loja: LOJA_PNZ, terminal: TERMINAL_01, permissoes: ['caixa.vender'] })
    montar()
    await esperar()
    expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão para vender no cupom fiscal')
    expect(screen.queryByRole('textbox', { name: 'Buscar produto' })).not.toBeInTheDocument()
    expect(m.proximaDoTerminal).not.toHaveBeenCalled()
    expect(estado.srv.vendasAbertas(T1, 'nfce')).toHaveLength(0)
  })

  it('FS-01 · cupom fiscal: série e próximo número do terminal, botão "Finalizar e emitir a NFC-e"; sem venda a tela fica, pronta para o próximo cupom', async () => {
    montar()
    await esperar()
    expect(m.proximaDoTerminal).toHaveBeenCalledWith(T1)
    expect(screen.getByRole('region', { name: 'Cupom fiscal · próxima série 1 · nº 4.823' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Formas de pagamento/ })).toHaveTextContent('Finalizar e emitir a NFC-e')
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/nfce')
    expect(screen.getByText('Consumidor não identificado')).toBeInTheDocument()
  })

  it('o DAV não muda: em /caixa/venda não há faixa do cupom fiscal nem leitura do terminal', async () => {
    estado.srv.abrirVenda(T1, 'dav')
    estado.srv.lancar(estado.srv.vendasAbertas(T1, 'dav')[0].id, 'p-6264', 1)
    montar('/caixa/venda')
    await esperar()
    expect(screen.getByRole('region', { name: 'Cupom' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /CPF na nota/ })).not.toBeInTheDocument()
    expect(m.proximaDoTerminal).not.toHaveBeenCalled()
    expect(m.listarAguardando).not.toHaveBeenCalled()
  })

  it('FS-01 · F1: o cliente do cadastro leva o documento dele para a nota ("CPF na nota")', async () => {
    vendaNfceDe100()
    montar()
    await esperar()
    await tecla('F1')
    const janela = screen.getByRole('dialog', { name: 'Identificar cliente' })
    fireEvent.change(within(janela).getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'mariana' } })
    await within(janela).findByRole('option', { name: /Mariana Albuquerque/ }, { timeout: 3000 })
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Identificar cliente' })).not.toBeInTheDocument())
    await esperar()
    const cupom = screen.getByRole('region', { name: /Cupom fiscal/ })
    expect(cupom).toHaveTextContent('Mariana Albuquerque')
    expect(cupom).toHaveTextContent('CPF na nota 123.456.789-09')
    expect(screen.getByRole('button', { name: /CPF na nota 123\.456\.789-09/ })).toBeInTheDocument()
  })

  it('FS-01 · CPF na nota sem cadastro: dígito errado bloqueia, o certo grava na venda e aparece no cupom; Tirar da nota apaga', async () => {
    const v = vendaNfceDe100()
    montar()
    await esperar()
    fireEvent.click(screen.getByRole('button', { name: 'CPF na nota' }))
    await esperar()
    const janela = screen.getByRole('dialog', { name: 'CPF na nota' })
    const campo = within(janela).getByRole('textbox', { name: 'CPF do consumidor' })
    const pôr = within(janela).getByRole('button', { name: /Pôr na nota/ })
    expect(pôr).toBeDisabled()
    fireEvent.change(campo, { target: { value: '12345678900' } })
    expect(campo).toHaveValue('123.456.789-00')
    expect(within(janela).getByText('CPF inválido: confira os números')).toBeInTheDocument()
    expect(pôr).toBeDisabled()
    fireEvent.change(campo, { target: { value: '12345678909' } })
    expect(pôr).toBeEnabled()
    fireEvent.click(pôr)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'CPF na nota' })).not.toBeInTheDocument())
    expect(m.definirCpf).toHaveBeenCalledWith(v, '12345678909')
    await esperar()
    expect(screen.getByRole('region', { name: /Cupom fiscal/ })).toHaveTextContent('CPF na nota 123.456.789-09')

    fireEvent.click(screen.getByRole('button', { name: /CPF na nota 123\.456\.789-09/ }))
    await esperar()
    const outra = screen.getByRole('dialog', { name: 'CPF na nota' })
    expect(within(outra).getByRole('textbox', { name: 'CPF do consumidor' })).toHaveValue('123.456.789-09')
    fireEvent.click(within(outra).getByRole('button', { name: 'Tirar da nota' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'CPF na nota' })).not.toBeInTheDocument())
    expect(m.definirCpf).toHaveBeenLastCalledWith(v, null)
    await esperar()
    expect(screen.getByRole('region', { name: /Cupom fiscal/ })).toHaveTextContent('Consumidor não identificado')
  })

  it('CPF na nota: o banco recusa (documento_invalido) e a janela fica aberta com a mensagem', async () => {
    vendaNfceDe100()
    m.definirCpf.mockRejectedValueOnce(new Error('CPF ou CNPJ inválido'))
    montar()
    await esperar()
    fireEvent.click(screen.getByRole('button', { name: 'CPF na nota' }))
    await esperar()
    const janela = screen.getByRole('dialog', { name: 'CPF na nota' })
    fireEvent.change(within(janela).getByRole('textbox', { name: 'CPF do consumidor' }), { target: { value: '12345678909' } })
    fireEvent.click(within(janela).getByRole('button', { name: /Pôr na nota/ }))
    expect(await within(janela).findByText('CPF ou CNPJ inválido')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'CPF na nota' })).toBeInTheDocument()
  })
})

describe('N01 · ao finalizar, a N02 emite no lugar da pré-visualização do cupom DAV (D10)', () => {
  it('FS-01 · autorizada: a N02 abre com a nota do finalizar_venda; ao concluir o aviso traz o número e o troco', async () => {
    const v = vendaNfceDe100()
    montar()
    await esperar()
    await pagarEFinalizar('120')
    const janela = await emissao()
    expect(janela).toHaveAttribute('data-nfce', 'nfce-1')
    expect(janela).toHaveAttribute('data-venda', v)
    expect(screen.queryByRole('document', { name: 'Cupom DAV' })).not.toBeInTheDocument()
    fireEvent.click(within(janela).getByRole('button', { name: 'Autorizada' }))
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Emitindo NFC-e' })).not.toBeInTheDocument()
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/1 autorizada · troco R$ 20,00')
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/nfce') // continua na venda: é a própria tela do cupom fiscal
    // a faixa relê as vendas aguardando (a venda fechou)
    expect(m.listarAguardando.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('FS-06 · contingência: aviso diz "emitida em contingência" e que a SEFAZ ainda não autorizou', async () => {
    vendaNfceDe100()
    montar()
    await esperar()
    await pagarEFinalizar('100')
    fireEvent.click(within(await emissao()).getByRole('button', { name: 'Contingência' }))
    await esperar()
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/1 emitida em contingência')
    expect(avisoDaTela()).toHaveTextContent('A SEFAZ ainda não autorizou esta nota')
  })

  it('P15 · voltou à venda sem emitir: a venda fica aguardando autorização e o aviso diz onde retomar', async () => {
    const v = vendaNfceDe100()
    montar()
    await esperar()
    await pagarEFinalizar('100')
    fireEvent.click(within(await emissao()).getByRole('button', { name: 'Voltar à venda' }))
    await esperar()
    expect(estado.srv.vendas.find((x) => x.id === v)).toMatchObject({ situacao: 'aguardando_autorizacao', numero: 1 })
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/1 finalizada · aguardando autorização')
    expect(avisoDaTela()).toHaveTextContent('Retome pelo aviso de vendas aguardando a SEFAZ')
  })

  it('P15 · venda abandonada na N07: o aviso diz "venda cancelada", sem afirmar mais nada', async () => {
    vendaNfceDe100()
    montar()
    await esperar()
    await pagarEFinalizar('100')
    fireEvent.click(within(await emissao()).getByRole('button', { name: 'Abandonar' }))
    await esperar()
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/1 · venda cancelada')
  })
})

describe('N01 · vendas aguardando a SEFAZ: o caminho para retomar', () => {
  it('sem pendência a faixa não mostra aviso', async () => {
    montar()
    await esperar()
    expect(screen.getByTestId('n01-faixa')).toBeInTheDocument()
    expect(screen.queryByText(/aguardando a SEFAZ/)).not.toBeInTheDocument()
    expect(m.listarAguardando).toHaveBeenCalledWith(T1)
  })

  it('duas vendas aguardando: aviso com a contagem, lista com a situação de cada nota e Retomar abre a N02 com a nota certa', async () => {
    m.listarAguardando.mockResolvedValue(PENDENTES)
    montar()
    await esperar()
    const faixa = screen.getByTestId('n01-faixa')
    expect(within(faixa).getByText('2 vendas aguardando a SEFAZ')).toBeInTheDocument()
    fireEvent.click(within(faixa).getByRole('button', { name: 'Ver' }))
    await esperar()
    const lista = screen.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })
    const linhas = within(lista).getAllByTestId('n01-pendente')
    expect(linhas).toHaveLength(2)
    expect(linhas[0]).toHaveTextContent('NFC-e 1 · 4.820')
    expect(linhas[0]).toHaveTextContent('R$ 95,00')
    expect(linhas[0]).toHaveTextContent('Ainda não enviada à SEFAZ')
    expect(linhas[0]).toHaveTextContent('Consumidor não identificado')
    expect(linhas[0]).toHaveTextContent('última tentativa 10:05')
    expect(linhas[1]).toHaveTextContent('NFC-e 1 · 4.821')
    expect(linhas[1]).toHaveTextContent('Rejeitada pela SEFAZ · 778')
    expect(linhas[1]).toHaveTextContent('Informado NCM inexistente [nItem:005]')
    expect(linhas[1]).toHaveTextContent('Mariana Albuquerque')

    fireEvent.click(within(linhas[1]).getByRole('button', { name: 'Retomar' }))
    await esperar()
    expect(screen.queryByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })).not.toBeInTheDocument()
    const janela = await emissao()
    expect(janela).toHaveAttribute('data-nfce', 'n-b')
    expect(janela).toHaveAttribute('data-venda', 'v-b')

    // a nota ficou autorizada: a faixa relê e o aviso diz o número retomado
    m.listarAguardando.mockResolvedValue([PENDENTES[0]])
    fireEvent.click(within(janela).getByRole('button', { name: 'Autorizada' }))
    await esperar()
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/4821 autorizada')
    expect(within(screen.getByTestId('n01-faixa')).getByText('1 venda aguardando a SEFAZ')).toBeInTheDocument()
  })

  it('retomada que volta sem emitir não perde a pendência: a faixa continua mostrando a venda', async () => {
    m.listarAguardando.mockResolvedValue([PENDENTES[0]])
    montar()
    await esperar()
    fireEvent.click(within(screen.getByTestId('n01-faixa')).getByRole('button', { name: 'Ver' }))
    await esperar()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })).getByRole('button', { name: 'Retomar' }))
    fireEvent.click(within(await emissao()).getByRole('button', { name: 'Voltar à venda' }))
    await esperar()
    expect(avisoDaTela()).toHaveTextContent('NFC-e 1/4820 finalizada · aguardando autorização')
    expect(within(screen.getByTestId('n01-faixa')).getByText('1 venda aguardando a SEFAZ')).toBeInTheDocument()
  })

  it('a leitura falha: a lista antiga continua e a janela mostra o erro; Atualizar lê de novo', async () => {
    m.listarAguardando.mockResolvedValueOnce(PENDENTES)
    montar()
    await esperar()
    fireEvent.click(within(screen.getByTestId('n01-faixa')).getByRole('button', { name: 'Ver' }))
    await esperar()
    const lista = screen.getByRole('dialog', { name: 'Vendas aguardando a SEFAZ' })
    m.listarAguardando.mockRejectedValueOnce(new Error('Sem conexão com o servidor'))
    fireEvent.click(within(lista).getByRole('button', { name: 'Atualizar' }))
    await esperar()
    expect(within(lista).getByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(within(lista).getAllByTestId('n01-pendente')).toHaveLength(2)
    m.listarAguardando.mockResolvedValueOnce([])
    fireEvent.click(within(lista).getByRole('button', { name: 'Atualizar' }))
    await esperar()
    expect(within(lista).getByTestId('n01-sem-pendencias')).toHaveTextContent('Nenhuma venda aguardando autorização')
    expect(within(lista).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sem conseguir ler na entrada: oferece tentar de novo em vez de dizer que não há pendência', async () => {
    m.listarAguardando.mockRejectedValueOnce(new Error('Sem conexão com o servidor'))
    montar()
    await esperar()
    const faixa = screen.getByTestId('n01-faixa')
    expect(within(faixa).getByRole('button', { name: /Tentar de novo/ })).toBeInTheDocument()
    m.listarAguardando.mockResolvedValueOnce(PENDENTES)
    fireEvent.click(within(faixa).getByRole('button', { name: /Tentar de novo/ }))
    await esperar()
    expect(within(faixa).getByText('2 vendas aguardando a SEFAZ')).toBeInTheDocument()
  })
})
