import { fireEvent, render, screen } from '@testing-library/react'
import { SimNao } from './SimNao'
import { useTeclas } from './useTeclas'

function abrir(extra?: { aoSim?: () => void; aoNao?: () => void }) {
  const aoSim = extra?.aoSim ?? vi.fn()
  const aoNao = extra?.aoNao ?? vi.fn()
  render(<SimNao aberta pergunta="Cancelar o item?" detalhe="Item 002 · Papelito" aoSim={aoSim} aoNao={aoNao} />)
  return { aoSim, aoNao }
}

describe('SimNao', () => {
  it('mostra a pergunta e o foco começa no Sim', () => {
    abrir()
    expect(screen.getByRole('dialog', { name: 'Confirmar' })).toBeInTheDocument()
    expect(screen.getByText('Cancelar o item?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sim/ })).toHaveFocus()
  })

  it.each([
    ['s', 'aoSim'],
    ['S', 'aoSim'],
    ['Enter', 'aoSim'],
    ['n', 'aoNao'],
    ['N', 'aoNao'],
    ['Escape', 'aoNao'],
  ] as const)('tecla %s chama %s', (tecla, quem) => {
    const f = abrir()
    fireEvent.keyDown(window, { key: tecla })
    expect(f[quem]).toHaveBeenCalledTimes(1)
    expect(f[quem === 'aoSim' ? 'aoNao' : 'aoSim']).not.toHaveBeenCalled()
  })

  it('os botões mostram as teclas S e N e respondem ao clique', () => {
    const f = abrir()
    const sim = screen.getByRole('button', { name: /Sim/ })
    const nao = screen.getByRole('button', { name: /Não/ })
    expect(sim).toHaveTextContent('S')
    expect(sim).toHaveAttribute('aria-keyshortcuts', 'S')
    expect(nao).toHaveAttribute('aria-keyshortcuts', 'N')
    fireEvent.click(nao)
    expect(f.aoNao).toHaveBeenCalledTimes(1)
  })

  it('aberta, os atalhos da tela de trás não respondem', () => {
    const f3 = vi.fn()
    function Tela() {
      useTeclas({ F3: f3, S: f3 })
      return <SimNao aberta pergunta="Cancelar o cupom?" aoSim={() => {}} aoNao={() => {}} />
    }
    render(<Tela />)
    fireEvent.keyDown(window, { key: 'F3' })
    fireEvent.keyDown(window, { key: 's' })
    expect(f3).not.toHaveBeenCalled()
  })
})
