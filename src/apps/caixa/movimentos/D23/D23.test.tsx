import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import MolduraCaixa from '@/apps/caixa/_moldura/moldura'
import { caminhoDaTela } from '@/apps/caixa/_moldura'
import { definirSessaoTeste, reiniciarSessaoTeste, TERMINAL_01 } from '@/lib/sessao/testes'
import rota from './rota'
import { linhaDoFechado, type SituacaoNoD23 } from './situacao'
import CaixaFechado from './Tela'

const estado = vi.hoisted(() => ({ atual: { situacao: 'fechado', ultimoFechado: null } as SituacaoNoD23 }))

vi.mock('./situacao', async (original) => ({
  ...(await original<typeof import('./situacao')>()),
  useSituacaoDoCaixa: () => estado.atual,
}))

const AGORA = '2026-11-24T19:05:00-03:00'
const FECHADO = { usuarioNome: 'Arthur', fechadoEm: '2026-11-24T18:12:30-03:00', automatico: false }

function Endereco() {
  return <p data-testid="endereco">{useLocation().pathname}</p>
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/caixa/fechado']}>
      <Routes>
        <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
          <Route index element={<p>Caixa livre (D02)</p>} />
          <Route path="fechado" element={<CaixaFechado />} />
          <Route path="abrir" element={<p>Abrir caixa (D01)</p>} />
          <Route path="fechamento" element={<p>Fechamento (D22)</p>} />
        </Route>
      </Routes>
      <Endereco />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  estado.atual = { situacao: 'fechado', ultimoFechado: FECHADO }
  definirSessaoTeste({ nome: 'Arthur', perfil: 'operador_caixa', terminal: TERMINAL_01, permissoes: ['caixa.abrir', 'caixa.vender'] })
})
afterEach(() => reiniciarSessaoTeste())

describe('D23 · Caixa fechado', () => {
  it('rota: /caixa/fechado, código D23', () => {
    expect(rota).toMatchObject({ codigo: 'D23', app: 'caixa', caminho: 'fechado', titulo: 'Caixa fechado' })
  })

  it('CX-01 · mostra "CAIXA FECHADO" e "Caixa de Arthur · fechado às 18:12 · 24/11/2026"', async () => {
    montar()
    expect(screen.getByRole('heading', { level: 1, name: 'CAIXA FECHADO' })).toBeInTheDocument()
    expect(screen.getByText('Caixa de Arthur · fechado às 18:12 · 24/11/2026')).toBeInTheDocument()
  })

  it('CX-01 · terminal que nunca teve caixa: "Terminal 01 · data do servidor"', async () => {
    estado.atual = { situacao: 'sem_caixa', ultimoFechado: null }
    montar()
    expect(await screen.findByText('Terminal 01 · 24/11/2026')).toBeInTheDocument()
  })

  it('CX-01 · não deixa lançar produto: a busca fica desligada', () => {
    montar()
    const busca = screen.getByRole('textbox', { name: 'Buscar produto' })
    expect(busca).toBeDisabled()
    fireEvent.change(busca, { target: { value: '6264' } })
    expect(busca).toHaveValue('')
  })

  it('CX-01 · nenhuma tecla da venda responde (F1, F3 pagar, F6, F7, F8, F10, F11 menu) e o rodapé não mostra teclas', async () => {
    montar()
    for (const tecla of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11']) {
      const ev = new KeyboardEvent('keydown', { key: tecla, bubbles: true, cancelable: true })
      window.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(true) // não chega ao navegador
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/fechado')
    const rodape = screen.getByRole('contentinfo')
    expect(within(rodape).queryByRole('list', { name: 'Teclas' })?.querySelectorAll('button').length ?? 0).toBe(0)
  })

  it('CX-01 · o menu ☰ (sangria, suprimento, troca, devolução, crédito) não abre', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'Menu principal' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/Sangria|Suprimento|Troca|Devolução|Crédito/)).not.toBeInTheDocument()
  })

  it('CX-01 · Abrir caixa tem o foco e leva ao D01 (pelo código da tela)', async () => {
    montar()
    const botao = screen.getByRole('button', { name: 'Abrir caixa' })
    expect(botao).toHaveFocus()
    fireEvent.click(botao)
    // /caixa/abrir quando o D01 estiver juntado; antes disso a moldura não conhece o D01 e cai em /caixa
    await waitFor(() => expect(screen.getByTestId('endereco').textContent).toBe(caminhoDaTela('D01')))
  })

  it('CX-01 · caixa aberto (tempo real do D01): sai do Caixa fechado para a venda', async () => {
    const r = montar()
    estado.atual = { situacao: 'aberto', ultimoFechado: null }
    await act(async () => {
      r.rerender(
        <MemoryRouter initialEntries={['/caixa/fechado']}>
          <Routes>
            <Route path="/caixa" element={<MolduraCaixa fonteHora={() => Promise.resolve(new Date(AGORA))} monotonico={() => Date.now()} />}>
              <Route index element={<p>Caixa livre (D02)</p>} />
              <Route path="fechado" element={<CaixaFechado />} />
            </Route>
          </Routes>
          <Endereco />
        </MemoryRouter>,
      )
    })
    await waitFor(() => expect(screen.getByText('Caixa livre (D02)')).toBeInTheDocument())
  })

  it('Dicas abre e Esc fecha', async () => {
    montar()
    fireEvent.click(screen.getAllByRole('button', { name: 'Dicas' })[0])
    expect(await screen.findByRole('dialog', { name: 'Dicas' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('endereco')).toHaveTextContent('/caixa/fechado')
  })
})

describe('D23 · linha do último caixa', () => {
  it('hora e data no fuso da loja', () => {
    // 02:59 UTC de 25/11 = 23:59 de 24/11 em Recife (fechado sozinho à meia-noite)
    expect(linhaDoFechado({ usuarioNome: 'Ana', fechadoEm: '2026-11-25T02:59:00Z', automatico: true })).toBe(
      'Caixa de Ana · fechado sozinho às 23:59 · 24/11/2026',
    )
  })
})
