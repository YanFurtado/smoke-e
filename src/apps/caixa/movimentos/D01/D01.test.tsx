import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ErroRpc } from '@/lib/rpc'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import type { CaixaFechado, TerminalInfo } from './banco'
import { filtrarValor, formatarDataCurta, formatarValor, lerValor } from './formato'
import rota from './rota'
import { _zerarSituacaoCaixa, useSituacaoCaixa } from './situacao'
import AbrirCaixa from './Tela'

const banco = vi.hoisted(() => ({
  lerTerminal: vi.fn(),
  lerUltimoFechado: vi.fn(),
  abrir: vi.fn(),
  assinarCaixas: vi.fn(),
  aoMudar: null as null | (() => void),
}))

vi.mock('./banco', () => ({
  lerTerminal: banco.lerTerminal,
  lerUltimoFechado: banco.lerUltimoFechado,
  abrir: banco.abrir,
  assinarCaixas: banco.assinarCaixas,
}))

// Servidor em 24/11/2026 07:58 (Recife).
const AGORA = '2026-11-24T07:58:00-03:00'

function info(mudar: Partial<TerminalInfo> = {}): TerminalInfo {
  return {
    terminal: { id: TERMINAL_01.id, numero: 1, nome: 'Terminal 01', serie_nfce: 1, ativo: true },
    loja: { id: 'loja-pnz', codigo: 'PNZ', nome: 'Smoke House PNZ', nome_fantasia: 'Smoke House', uf: 'PE' },
    usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: true },
    caixa: null,
    fundo_troco_sugerido: 150,
    aviso_meia_noite: false,
    agora: AGORA,
    ...mudar,
  }
}

const CAIXA_ABERTO = { id: 'cx-2', aberto_em: AGORA, usuario_id: 'u-arthur', usuario_nome: 'Arthur', fundo_troco: 150 }
const FECHADO: CaixaFechado = { id: 'cx-1', usuarioNome: 'Arthur', abertoEm: '2026-11-23T08:00:00-03:00', fechadoEm: '2026-11-23T18:12:00-03:00', automatico: false }

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar(url = '/caixa/abrir') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="abrir" element={<AbrirCaixa />} />
          <Route path="fechado" element={<p>Caixa fechado (D23)</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

async function janela() {
  return screen.findByRole('dialog', { name: 'Abrir caixa' })
}

beforeEach(() => {
  _zerarSituacaoCaixa()
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.abrir', 'caixa.vender'] })
  banco.lerTerminal.mockReset().mockResolvedValue(info())
  banco.lerUltimoFechado.mockReset().mockResolvedValue(null)
  banco.abrir.mockReset()
  banco.assinarCaixas.mockReset().mockImplementation((_id: string, aoMudar: () => void) => {
    banco.aoMudar = aoMudar
    return () => {
      banco.aoMudar = null
    }
  })
})
afterEach(() => {
  reiniciarSessaoTeste()
})

describe('D01 · Abrir caixa', () => {
  it('rota: /caixa/abrir, código D01, permissão caixa.abrir', () => {
    expect(rota).toMatchObject({ codigo: 'D01', app: 'caixa', caminho: 'abrir', titulo: 'Abrir caixa', permissao: 'caixa.abrir' })
  })

  it('CX-01 · usuário fixo do terminal já preenchido e só leitura; senha; fundo de troco sugerido pelas Regras do caixa', async () => {
    montar()
    const j = await janela()
    const usuario = await within(j).findByRole('textbox', { name: 'Usuário' })
    expect(usuario).toHaveValue('Arthur')
    expect(usuario).toHaveAttribute('readonly')
    fireEvent.change(usuario, { target: { value: 'Ana' } })
    expect(usuario).toHaveValue('Arthur')
    expect(within(j).getByLabelText('Senha')).toHaveAttribute('type', 'password')
    expect(within(j).getByRole('textbox', { name: 'Fundo de troco' })).toHaveValue('150,00')
    expect(within(j).getByText('Sugestão de HOST › Configurações › Regras do caixa')).toBeInTheDocument()
    expect(within(j).getByText('Terminal 01 · 24/11/2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'CAIXA FECHADO' })).toBeInTheDocument()
    expect(banco.lerTerminal).toHaveBeenCalledWith(TERMINAL_01.id)
  })

  it('CX-01 · a senha recebe o foco; Enter abre o caixa do usuário fixo naquele terminal com o fundo digitado', async () => {
    banco.abrir.mockResolvedValue('cx-novo')
    montar()
    const j = await janela()
    const senha = await within(j).findByLabelText('Senha')
    await waitFor(() => expect(senha).toHaveFocus())
    const fundo = within(j).getByRole('textbox', { name: 'Fundo de troco' })
    fireEvent.change(fundo, { target: { value: '200,5' } })
    fireEvent.blur(fundo)
    expect(fundo).toHaveValue('200,50')
    fireEvent.change(senha, { target: { value: '1234' } })
    banco.lerTerminal.mockResolvedValue(info({ caixa: CAIXA_ABERTO }))
    fireEvent.submit(senha.closest('form')!)
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
    expect(banco.abrir).toHaveBeenCalledWith(TERMINAL_01.id, '1234', 200.5)
    expect(screen.getByText('Caixa livre (D02)')).toBeInTheDocument()
  })

  it('CX-01 · "Senha incorreta" não entra: mostra no campo e fica na janela', async () => {
    banco.abrir.mockRejectedValue(new ErroRpc('senha_incorreta', 'Senha incorreta'))
    montar()
    const j = await janela()
    const senha = await within(j).findByLabelText('Senha')
    fireEvent.change(senha, { target: { value: '9999' } })
    fireEvent.click(within(j).getByRole('button', { name: /Abrir caixa/ }))
    expect(await within(j).findByText('Senha incorreta')).toBeInTheDocument()
    expect(senha).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/abrir')
    // corrigir a senha tira o erro
    fireEvent.change(senha, { target: { value: '1' } })
    expect(within(j).queryByText('Senha incorreta')).not.toBeInTheDocument()
  })

  it('CX-01 · usuário inativo não entra: aviso no usuário, senha e botão desligados, nada vai ao banco', async () => {
    banco.lerTerminal.mockResolvedValue(info({ usuario_fixo: { id: 'u-arthur', nome: 'Arthur', ativo: false } }))
    montar()
    const j = await janela()
    expect(await within(j).findByText('Usuário inativo')).toBeInTheDocument()
    expect(within(j).getByLabelText('Senha')).toBeDisabled()
    const botao = within(j).getByRole('button', { name: /Abrir caixa/ })
    expect(botao).toBeDisabled()
    fireEvent.submit(within(j).getByLabelText('Senha').closest('form')!)
    expect(banco.abrir).not.toHaveBeenCalled()
  })

  it('CX-01 · usuário desativado depois que a janela abriu: o banco recusa "Usuário inativo"', async () => {
    banco.abrir.mockRejectedValue(new ErroRpc('usuario_inativo', 'Usuário inativo'))
    montar()
    const j = await janela()
    fireEvent.change(await within(j).findByLabelText('Senha'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Abrir caixa/ }))
    expect(await within(j).findByText('Usuário inativo')).toBeInTheDocument()
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/abrir')
  })

  it('CX-01 · senha vazia e fundo vazio não vão ao banco', async () => {
    montar()
    const j = await janela()
    await within(j).findByLabelText('Senha')
    fireEvent.change(within(j).getByRole('textbox', { name: 'Fundo de troco' }), { target: { value: '' } })
    fireEvent.click(within(j).getByRole('button', { name: /Abrir caixa/ }))
    expect(await within(j).findByText('Informe a senha')).toBeInTheDocument()
    expect(within(j).getByText('Informe o fundo de troco')).toBeInTheDocument()
    expect(banco.abrir).not.toHaveBeenCalled()
  })

  it('CX-01 · terminal sem usuário fixo: avisa e não deixa abrir', async () => {
    banco.lerTerminal.mockResolvedValue(info({ usuario_fixo: null }))
    montar()
    const j = await janela()
    expect(await within(j).findByText('Este terminal não tem usuário fixo')).toBeInTheDocument()
    expect(within(j).getByRole('button', { name: /Abrir caixa/ })).toBeDisabled()
  })

  it('CX-01 · Esc fecha a janela e volta para o Caixa fechado', async () => {
    montar()
    await janela()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('CX-01 · caixa aberto em outra aba (tempo real): sai do Abrir caixa para o Caixa livre', async () => {
    montar()
    await janela()
    banco.lerTerminal.mockResolvedValue(info({ caixa: CAIXA_ABERTO }))
    await act(async () => banco.aoMudar?.())
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^\/caixa$/))
  })

  it('CX-01 · erro geral do banco aparece na janela', async () => {
    banco.abrir.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    montar()
    const j = await janela()
    fireEvent.change(await within(j).findByLabelText('Senha'), { target: { value: '1234' } })
    fireEvent.click(within(j).getByRole('button', { name: /Abrir caixa/ }))
    expect(await within(j).findByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
  })
})

function Situacao() {
  const s = useSituacaoCaixa()
  return (
    <p data-testid="situacao">
      {s.situacao}
      {s.ultimoFechado ? ` ${s.ultimoFechado.usuarioNome}` : ''}
      {s.caixa ? ` ${s.caixa.usuario_nome}` : ''}
    </p>
  )
}

describe('D01 · useSituacaoCaixa (para a moldura escolher D01, D23 ou D02)', () => {
  it('aberto, fechado (com o último caixa) e sem caixa', async () => {
    banco.lerTerminal.mockResolvedValue(info({ caixa: CAIXA_ABERTO }))
    const { unmount } = render(<Situacao />)
    expect(screen.getByTestId('situacao')).toHaveTextContent('carregando')
    await waitFor(() => expect(screen.getByTestId('situacao')).toHaveTextContent('aberto Arthur'))
    expect(banco.lerUltimoFechado).not.toHaveBeenCalled()

    // fechou no D22 (ou à meia-noite): o tempo real avisa
    banco.lerTerminal.mockResolvedValue(info())
    banco.lerUltimoFechado.mockResolvedValue(FECHADO)
    await act(async () => banco.aoMudar?.())
    await waitFor(() => expect(screen.getByTestId('situacao')).toHaveTextContent('fechado Arthur'))
    unmount()

    _zerarSituacaoCaixa()
    banco.lerUltimoFechado.mockResolvedValue(null)
    render(<Situacao />)
    await waitFor(() => expect(screen.getByTestId('situacao')).toHaveTextContent('sem_caixa'))
  })

  it('sem terminal no aparelho: sem_terminal, sem ir ao banco', () => {
    definirSessaoTeste({ nome: 'Arthur', terminal: null })
    render(<Situacao />)
    expect(screen.getByTestId('situacao')).toHaveTextContent('sem_terminal')
    expect(banco.lerTerminal).not.toHaveBeenCalled()
  })

  it('erro na primeira leitura vira erro; erro depois mantém o que sabia', async () => {
    banco.lerTerminal.mockRejectedValueOnce(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    render(<Situacao />)
    await waitFor(() => expect(screen.getByTestId('situacao')).toHaveTextContent('erro'))
    banco.lerTerminal.mockResolvedValue(info({ caixa: CAIXA_ABERTO }))
    await act(async () => banco.aoMudar?.())
    await waitFor(() => expect(screen.getByTestId('situacao')).toHaveTextContent('aberto'))
    banco.lerTerminal.mockRejectedValue(new ErroRpc('sem_conexao', 'Sem conexão com o servidor'))
    await act(async () => banco.aoMudar?.())
    expect(screen.getByTestId('situacao')).toHaveTextContent('aberto')
  })

  it('duas telas com o hook dividem uma assinatura só do terminal', async () => {
    render(
      <>
        <Situacao />
        <Situacao />
      </>,
    )
    await waitFor(() => expect(screen.getAllByTestId('situacao')[0]).toHaveTextContent('sem_caixa'))
    expect(banco.assinarCaixas).toHaveBeenCalledTimes(1)
  })
})

describe('D01 · formatos', () => {
  it('fundo de troco: lê e escreve no formato brasileiro', () => {
    expect(lerValor('150')).toBe(150)
    expect(lerValor('150,5')).toBe(150.5)
    expect(lerValor('1.500,00')).toBe(1500)
    expect(lerValor('1.500')).toBe(1500)
    expect(lerValor('150.25')).toBe(150.25)
    expect(lerValor('')).toBeNull()
    expect(lerValor('1,2,3')).toBeNull()
    expect(formatarValor(1500.5)).toBe('1.500,50')
    expect(filtrarValor('R$ -150,00a')).toBe('150,00')
  })

  it('data curta no fuso da loja, não do computador', () => {
    // 01:30 de 25/11 em UTC ainda é 24/11 em Recife
    expect(formatarDataCurta(Date.parse('2026-11-25T01:30:00Z'))).toBe('24/11/2026')
  })
})
